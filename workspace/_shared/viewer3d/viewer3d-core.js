/**
 * The 3D view behind the shared model viewer: one WebGL canvas showing one model.
 *
 * Ported from the app's own 3D comparison tab (src/lib/three/viewer.ts, MIT), which came
 * from the top3d.ai arena viewer, as plain JavaScript for report pages:
 *
 *   • every model is scaled into the same 2-unit box and centred, whatever its export scale
 *   • four looks: textured (PBR), clay, wireframe over a near-black body, geometry normals
 *   • quad wireframe when the file declares FB_ngon_encoding (Tripo does), else triangles
 *   • a local Draco decoder (no internet), at most two decoder workers
 *   • camera state in and out, so two views can move together
 *
 * Loaded on demand by viewer3d.js; it imports three.js from ./three/ (copied there by
 * scripts/viewer3d/vendor-three.mjs).
 */
import * as THREE from './three/build/three.module.min.js'
import { GLTFLoader } from './three/examples/jsm/loaders/GLTFLoader.js'
import { DRACOLoader } from './three/examples/jsm/loaders/DRACOLoader.js'
import { MeshoptDecoder } from './three/examples/jsm/libs/meshopt_decoder.module.js'
import { OrbitControls } from './three/examples/jsm/controls/OrbitControls.js'
import { RoomEnvironment } from './three/examples/jsm/environments/RoomEnvironment.js'

const DRACO_PATH = new URL('./three/examples/jsm/libs/draco/gltf/', import.meta.url).href
let sharedDraco = null
function draco() {
  if (!sharedDraco) {
    sharedDraco = new DRACOLoader()
    sharedDraco.setDecoderPath(DRACO_PATH)
    sharedDraco.setWorkerLimit(2)
  }
  return sharedDraco
}

const CLAY = 0xc2c2c6
const WIRE_BODY = 0x0b0b0d
const WIRE_LINE = 0xffffff

/**
 * Recover polygons from a triangulated glTF. With FB_ngon_encoding the triangles of one
 * polygon are consecutive and share their first index, so an edge used once inside such a
 * group is the polygon's outline and an edge used twice is an internal diagonal.
 */
function ngonGroups(geo) {
  const index = geo.index
  const pos = geo.attributes.position
  const triCount = index ? index.count / 3 : (pos?.count ?? 0) / 3
  const at = index ? i => index.getX(i) : i => i
  const sizes = []
  let i = 0
  while (i < triCount) {
    const first = at(i * 3)
    let j = i + 1
    while (j < triCount && at(j * 3) === first) j++
    sizes.push(j - i)
    i = j
  }
  return sizes
}

function ngonEdgeGeometry(geo) {
  const index = geo.index
  const pos = geo.attributes.position
  const at = index ? i => index.getX(i) : i => i
  const out = [], ea = [], eb = [], used = []
  let tri = 0
  for (const size of ngonGroups(geo)) {
    ea.length = eb.length = used.length = 0
    for (let t = tri; t < tri + size; t++) {
      const a = at(t * 3), b = at(t * 3 + 1), c = at(t * 3 + 2)
      for (const [u, v] of [[a, b], [b, c], [c, a]]) {
        const lo = Math.min(u, v), hi = Math.max(u, v)
        let found = -1
        for (let k = 0; k < ea.length; k++) if (ea[k] === lo && eb[k] === hi) { found = k; break }
        if (found >= 0) used[found]++
        else { ea.push(lo); eb.push(hi); used.push(1) }
      }
    }
    for (let k = 0; k < ea.length; k++) {
      if (used[k] !== 1) continue
      out.push(pos.getX(ea[k]), pos.getY(ea[k]), pos.getZ(ea[k]), pos.getX(eb[k]), pos.getY(eb[k]), pos.getZ(eb[k]))
    }
    tri += size
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(out, 3))
  return g
}

export class ModelViewer {
  /** @param {HTMLElement} container */
  constructor(container) {
    this.container = container
    this.onCameraChange = null
    this.originalMaterials = new Map()
    this.ownedMaterials = new Set()
    this.wireOverlays = new Set()
    this.wireGeometry = new Map()
    this.ngonDeclared = false
    this.disposed = false
    this.applying = false
    this.mode = 'pbr'
    this.root = new THREE.Group()
    this.scene = new THREE.Scene()
    this.envRT = null

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    this.renderer.setClearColor(0x000000, 0)
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.05
    container.appendChild(this.renderer.domElement)

    this.camera = new THREE.PerspectiveCamera(40, 1, 0.01, 200)
    this.camera.position.set(0, 0.4, 4)
    this.controls = new OrbitControls(this.camera, this.renderer.domElement)
    this.controls.enableDamping = true
    this.controls.dampingFactor = 0.08
    this.controls.minDistance = 0.4
    this.controls.maxDistance = 40
    this.controls.autoRotateSpeed = 0.9
    this.controls.addEventListener('change', () => {
      if (!this.applying && this.onCameraChange) this.onCameraChange(this.cameraState())
    })
    // A hand on the model stops the spin: nothing is worse than the model creeping away.
    this.controls.addEventListener('start', () => this.setAutoRotate(false))

    this.pmrem = new THREE.PMREMGenerator(this.renderer)
    this.lightsClay = new THREE.Group()
    this.lightsClay.add(new THREE.HemisphereLight(0xffffff, 0x1a1a20, 1.15))
    const key = new THREE.DirectionalLight(0xffffff, 1.1)
    key.position.set(4, 7, 5)
    const fill = new THREE.DirectionalLight(0xffffff, 0.35)
    fill.position.set(-5, 2, -4)
    this.lightsClay.add(key, fill)
    this.lightsPbr = new THREE.Group()
    this.lightsPbr.add(new THREE.AmbientLight(0xffffff, 0.35))
    const pk = new THREE.DirectionalLight(0xffffff, 1.1)
    pk.position.set(6, 8, 5)
    const pr = new THREE.DirectionalLight(0xffffff, 0.4)
    pr.position.set(-6, -3, -5)
    this.lightsPbr.add(pk, pr)
    this.scene.add(this.root)

    this.ro = new ResizeObserver(() => this.resize())
    this.ro.observe(container)
    this.resize()
    this.tick = this.tick.bind(this)
    this.raf = requestAnimationFrame(this.tick)
  }

  /**
   * Show a model. `data` is the file's bytes (GLB, or glTF JSON whose buffers sit beside
   * `url`); `rotation` is [x, y, z] in degrees, for exports that face the wrong way.
   * Resolves with the model's numbers.
   */
  async load(data, url, rotation = null) {
    const loader = new GLTFLoader()
    loader.setDRACOLoader(draco())
    loader.setMeshoptDecoder(MeshoptDecoder)
    const base = new URL('./', new URL(url, document.baseURI)).href
    const gltf = await loader.parseAsync(data, base)
    if (this.disposed) return null
    this.clearModel()
    this.ngonDeclared = (gltf.parser?.json?.extensionsUsed ?? []).includes('FB_ngon_encoding')

    const model = gltf.scene
    // Rotate first, so the box (and the centring) is measured on the orientation shown.
    // Then scale the longest side to 2 units and centre on what the scaled model measures:
    // `position` acts outside the scale, so a centre taken before scaling is off.
    if (rotation) model.rotation.set(...rotation.map(d => (d || 0) * Math.PI / 180))
    model.updateMatrixWorld(true)
    const size = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3())
    model.scale.setScalar(2 / (Math.max(size.x, size.y, size.z) || 1))
    model.updateMatrixWorld(true)
    model.position.sub(new THREE.Box3().setFromObject(model).getCenter(new THREE.Vector3()))
    this.root.add(model)

    const stats = { vertices: 0, triangles: 0, meshes: 0, materials: 0, textureSize: 0, textured: false, vertexColors: false }
    const materials = new Set()
    model.traverse(o => {
      if (!o.isMesh) return
      stats.meshes++
      const geo = o.geometry
      if (!geo.attributes.normal) geo.computeVertexNormals()
      const pos = geo.attributes.position
      if (pos) stats.vertices += pos.count
      stats.triangles += geo.index ? geo.index.count / 3 : (pos?.count ?? 0) / 3
      if (geo.attributes.color) stats.vertexColors = true
      this.originalMaterials.set(o, o.material)
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        if (!m) continue
        materials.add(m)
        if (m.map) stats.textured = true
        for (const t of [m.map, m.normalMap, m.roughnessMap, m.metalnessMap, m.emissiveMap]) {
          const img = t?.image
          if (img?.width) stats.textureSize = Math.max(stats.textureSize, img.width, img.height ?? 0)
        }
      }
    })
    stats.materials = materials.size
    stats.triangles = Math.round(stats.triangles)
    stats.quads = this.ngonDeclared
    this.frame()
    this.setMode(this.mode)
    return stats
  }

  /** 'pbr' (textured), 'solid' (clay), 'wire' or 'normals'. */
  setMode(mode) {
    this.mode = mode
    this.releaseOwned()
    if (mode === 'pbr' && !this.envRT) {
      // A procedural room instead of an HDRI: no download, works offline.
      const room = new RoomEnvironment()
      this.envRT = this.pmrem.fromScene(room, 0.04)
      room.dispose?.()
    }
    this.scene.environment = mode === 'pbr' ? this.envRT?.texture ?? null : null
    this.lightsPbr.removeFromParent()
    this.lightsClay.removeFromParent()
    if (mode === 'pbr') this.scene.add(this.lightsPbr)
    else if (mode === 'solid' || mode === 'wire') this.scene.add(this.lightsClay)

    for (const [mesh, original] of this.originalMaterials) {
      if (mode === 'pbr') { mesh.material = original; continue }
      if (mode === 'solid') {
        mesh.material = this.own(new THREE.MeshStandardMaterial({ color: CLAY, metalness: 0, roughness: 0.85, side: THREE.DoubleSide }))
        continue
      }
      if (mode === 'normals') { mesh.material = this.own(new THREE.MeshNormalMaterial({ side: THREE.DoubleSide })); continue }
      // Wireframe: an unlit near-black body pushed back a hair, so the white edges sit on top
      // and the far side's edges stay hidden (a see-through wireframe reads as noise).
      mesh.material = this.own(new THREE.MeshBasicMaterial({
        color: WIRE_BODY, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
      }))
      let wire = this.wireGeometry.get(mesh)
      if (!wire) {
        wire = this.ngonDeclared ? ngonEdgeGeometry(mesh.geometry) : new THREE.WireframeGeometry(mesh.geometry)
        this.wireGeometry.set(mesh, wire)
      }
      // Opaque on purpose: a transparent line material moves into the sorted pass and hidden
      // edges bleed through.
      const lines = new THREE.LineSegments(wire, this.own(new THREE.LineBasicMaterial({ color: WIRE_LINE })))
      lines.renderOrder = (mesh.renderOrder || 0) + 1
      mesh.add(lines)
      this.wireOverlays.add(lines)
    }
  }

  /**
   * Pull the camera back to a framing that fits the model from three-quarters above. It fits
   * the model's height and the circle its footprint sweeps, so it stays in frame as it spins.
   */
  frame() {
    const box = new THREE.Box3().setFromObject(this.root)
    if (box.isEmpty()) return
    this.applying = true
    const size = box.getSize(new THREE.Vector3())
    const centre = box.getCenter(new THREE.Vector3())
    const tanV = Math.tan(this.camera.fov * Math.PI / 360)
    const tanH = tanV * this.camera.aspect
    const sweep = Math.hypot(size.x, size.z) / 2
    const dist = Math.max(sweep / tanH, size.y / 2 / tanV) * 1.15 + sweep * 0.6
    const dir = new THREE.Vector3(0.55, 0.32, 1).normalize()
    this.camera.position.copy(centre).addScaledVector(dir, dist)
    this.controls.target.copy(centre)
    this.controls.update()
    this.applying = false
  }

  /** The point of the model under a screen position (client pixels), in the viewer's units, or null. */
  pick(clientX, clientY) {
    const r = this.renderer.domElement.getBoundingClientRect()
    const ndc = new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1)
    const ray = new THREE.Raycaster()
    ray.setFromCamera(ndc, this.camera)
    const hit = ray.intersectObject(this.root, true).find(h => h.object.isMesh)
    return hit ? hit.point.toArray().map(v => Math.round(v * 1000) / 1000) : null
  }

  cameraState() {
    const p = this.camera.position, t = this.controls.target
    return { pos: [p.x, p.y, p.z], target: [t.x, t.y, t.z] }
  }

  /** Take another view's camera without echoing the change back to it. */
  applyCamera(state) {
    this.applying = true
    this.camera.position.set(...state.pos)
    this.controls.target.set(...state.target)
    this.controls.update()
    this.applying = false
  }

  setAutoRotate(on) {
    this.controls.autoRotate = on
    this.onAutoRotate?.(on)
  }

  get autoRotating() { return this.controls.autoRotate }

  own(material) { this.ownedMaterials.add(material); return material }

  /** Drop every material and overlay this viewer made; never the loaded model's own. */
  releaseOwned() {
    const cached = new Set(this.wireGeometry.values())
    for (const lines of this.wireOverlays) {
      lines.removeFromParent()
      if (!cached.has(lines.geometry)) lines.geometry.dispose()
    }
    this.wireOverlays.clear()
    for (const m of this.ownedMaterials) m.dispose()
    this.ownedMaterials.clear()
  }

  clearModel() {
    this.releaseOwned()
    for (const g of this.wireGeometry.values()) g.dispose()
    this.wireGeometry.clear()
    this.originalMaterials.clear()
    for (const child of [...this.root.children]) {
      this.root.remove(child)
      child.traverse(o => {
        if (!o.isMesh) return
        o.geometry?.dispose()
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
          if (!m) continue
          for (const value of Object.values(m)) if (value?.isTexture) value.dispose()
          m.dispose()
        }
      })
    }
  }

  resize() {
    const w = this.container.clientWidth || 1, h = this.container.clientHeight || 1
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
  }

  tick() {
    if (this.disposed) return
    this.raf = requestAnimationFrame(this.tick)
    this.controls.update()
    this.renderer.render(this.scene, this.camera)
  }

  dispose() {
    this.disposed = true
    cancelAnimationFrame(this.raf)
    this.ro.disconnect()
    this.controls.dispose()
    this.clearModel()
    this.envRT?.dispose()
    this.pmrem.dispose()
    this.renderer.dispose()
    this.renderer.forceContextLoss?.()
    this.renderer.domElement.remove()
  }
}
