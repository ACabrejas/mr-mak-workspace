/**
 * Shared 3D model viewer for Workspace report pages: a model shelf.
 *
 * A shelf is one 3D view with the models below it as thumbnails, optionally in groups (one
 * per asset page, say). The first model shows as soon as the shelf is on screen; a click on a
 * thumbnail shows another. The view turns, zooms and pans with the mouse or a finger, has
 * four looks (textured, clay, wireframe, normals), a spin, a side-by-side compare with the
 * cameras moving together, and a full-window mode. three.js loads only when a shelf first
 * becomes visible, and a shelf that leaves the screen (a hidden tab or wiki page) gives its
 * graphics memory back.
 *
 *   <link rel="stylesheet" href="../_shared/viewer3d/viewer3d.css">
 *   <script type="module" src="../_shared/viewer3d/viewer3d.js"></script>
 *   <div data-model-shelf><script type="application/json">{"models": [{"url": "models/a.glb"}]}</script></div>
 *   <div data-model-shelf data-src="models/shelf.json"></div>
 *
 * The data format, and how to prepare FBX, OBJ and .blend files with thumbnails, is in
 * README.md beside this file. Shelves added to the page later mount by themselves; a classic
 * script can also call window.viewer3d.mount(element, data).
 */
const CACHE_LIMIT = 256 * 1024 * 1024
const MODES = [['pbr', 'Textured'], ['solid', 'Clay'], ['wire', 'Wireframe'], ['normals', 'Normals']]
const ICONS = {
  spin: '<path d="M20 12a8 8 0 1 1-2.34-5.66"/><path d="M20 4v5h-5"/>',
  compare: '<rect x="3" y="5" width="7.5" height="14" rx="1.5"/><rect x="13.5" y="5" width="7.5" height="14" rx="1.5"/>',
  reset: '<path d="M4 9V4h5"/><path d="M20 15v5h-5"/><path d="M4 4l6 6M20 20l-6-6"/>',
  expand: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  collapse: '<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/>',
  download: '<path d="M12 4v11"/><path d="m7 10 5 5 5-5"/><path d="M5 20h14"/>',
  cube: '<path d="m12 3 8 4.5v9L12 21l-8-4.5v-9z"/><path d="m4 7.5 8 4.5 8-4.5M12 12v9"/>',
}
const icon = name => `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ICONS[name]}</svg>`
const esc = text => String(text ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
const num = n => Number(n).toLocaleString('en-US')
const megabytes = bytes => bytes >= 1048576 ? `${(bytes / 1048576).toFixed(bytes >= 10 * 1048576 ? 0 : 1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`

let corePromise = null
const core = () => (corePromise ||= import('./viewer3d-core.js'))

// Model bytes stay in memory for a while, so going back to a page or a model is instant.
const cache = new Map()
let cached = 0
async function fetchModel(url, onProgress, signal) {
  if (cache.has(url)) {
    const data = cache.get(url)
    cache.delete(url)
    cache.set(url, data)
    return data
  }
  const response = await fetch(url, { signal })
  if (!response.ok) throw new Error(`the file could not be read (${response.status})`)
  const total = Number(response.headers.get('content-length')) || 0
  let data
  if (response.body && total) {
    const reader = response.body.getReader()
    const chunks = []
    let loaded = 0
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      chunks.push(value)
      loaded += value.length
      onProgress?.(Math.min(loaded, total), total)
    }
    const bytes = new Uint8Array(loaded)
    let at = 0
    for (const chunk of chunks) { bytes.set(chunk, at); at += chunk.length }
    data = bytes.buffer
  } else {
    data = await response.arrayBuffer()
  }
  cache.set(url, data)
  cached += data.byteLength
  for (const [key, value] of cache) {
    if (cached <= CACHE_LIMIT || key === url) break
    cache.delete(key)
    cached -= value.byteLength
  }
  return data
}

/** Read a shelf's data and make every file path absolute (relative to the JSON file or page). */
async function readData(element) {
  let data, base = document.baseURI
  if (element.dataset.src) {
    base = new URL(element.dataset.src, document.baseURI).href
    const response = await fetch(base)
    if (!response.ok) throw new Error(`The model list could not be read (${response.status}).`)
    data = await response.json()
  } else {
    const script = element.querySelector(':scope > script[type="application/json"]')
    data = script ? JSON.parse(script.textContent || '{}') : {}
  }
  return normalise(data, base)
}

function normalise(data, base = document.baseURI) {
  const absolute = value => (value ? new URL(value, base).href : '')
  const groups = (data.groups?.length ? data.groups : [{ models: data.models || [] }]).map(group => ({
    ...group,
    models: (group.models || []).filter(model => model?.url).map((model, i) => ({
      ...model,
      id: model.id || `${group.title || 'model'}-${i}`,
      label: model.label || decodeURIComponent(model.url.split('/').pop().replace(/\.[^.]+$/, '')),
      url: absolute(model.url),
      original: absolute(model.original || model.url),
      thumb: absolute(model.thumb),
      group,
    })),
  })).filter(group => group.models.length)
  return { ...data, groups, models: groups.flatMap(group => group.models) }
}

const shelves = new Map()
let visibility = null

class Shelf {
  constructor(element, data) {
    this.el = element
    this.data = data
    this.models = data.models
    this.mode = data.mode || this.models[0]?.mode || 'pbr'
    this.spin = data.spin ?? true
    this.comparing = false
    this.viewers = [null, null]
    this.shown = [null, null]
    this.loads = [null, null]
    this.releaseTimer = 0
    this.current = this.models.find(m => m.id === data.start) || this.models[0]
    this.render()
  }

  render() {
    const d = this.data
    const count = this.models.length
    const stages = [...new Set(this.models.map(m => m.stage).filter(Boolean))]
    this.el.classList.add('v3d')
    this.el.classList.toggle('v3d-catalog', d.layout === 'catalog')
    this.el.classList.toggle('v3d-strip', d.layout === 'strip')
    this.el.classList.toggle('v3d-single', count === 1)
    this.el.innerHTML = `
      ${d.title !== '' ? `<div class="v3d-head"><h2>${esc(d.title || 'Models')}</h2><span>${count} model${count === 1 ? '' : 's'}</span></div>` : ''}
      <div class="v3d-body">
        <div class="v3d-view">
          <div class="v3d-stage">
            <div class="v3d-panes"><div class="v3d-pane" data-pane="0"><div class="v3d-tag"></div></div><div class="v3d-pane" data-pane="1" hidden><div class="v3d-tag"></div></div></div>
            <div class="v3d-status" role="status" hidden></div>
            <div class="v3d-hint">Drag to turn · right-drag to move · click, then scroll to zoom</div>
          </div>
          <div class="v3d-tools" role="toolbar" aria-label="3D view">
            <div class="v3d-modes">${MODES.map(([m, label]) => `<button type="button" data-mode="${m}" aria-pressed="${m === this.mode}">${label}</button>`).join('')}</div>
            <button type="button" class="v3d-icon" data-act="spin" aria-pressed="${this.spin}" title="Spin">${icon('spin')}</button>
            ${count > 1 ? `<button type="button" class="v3d-icon" data-act="compare" aria-pressed="false" title="Compare two models side by side">${icon('compare')}</button>` : ''}
            <button type="button" class="v3d-icon" data-act="reset" title="Reset the view">${icon('reset')}</button>
            <button type="button" class="v3d-icon" data-act="expand" aria-pressed="false" title="Full window (Esc to leave)">${icon('expand')}</button>
          </div>
        </div>
        <div class="v3d-info"></div>
        <div class="v3d-shelf">
          ${d.filter ? `<div class="v3d-filter"><input type="search" placeholder="Find a model" aria-label="Find a model">${stages.length > 1 ? stages.map(s => `<button type="button" data-stage="${esc(s)}" aria-pressed="false">${esc(s)}</button>`).join('') : ''}</div>` : ''}
          <div class="v3d-groups">${this.data.groups.map((group, g) => `
            <section class="v3d-group" data-group="${g}">
              ${group.title ? `<div class="v3d-group-head">${this.groupTitle(group)}<span>${group.models.length}</span></div>` : ''}
              <div class="v3d-thumbs">${group.models.map(m => this.thumb(m)).join('')}</div>
            </section>`).join('')}</div>
          <p class="v3d-none" hidden>No model matches.</p>
        </div>
      </div>`
    this.panes = [...this.el.querySelectorAll('.v3d-pane')]
    this.status = this.el.querySelector('.v3d-status')
    this.info = this.el.querySelector('.v3d-info')
    this.el.addEventListener('click', event => this.click(event))
    for (const pane of this.panes) {
      // Scrolling the page past the view must not zoom it: the wheel zooms only after a click.
      pane.addEventListener('pointerdown', () => this.zoom(pane, true))
      pane.addEventListener('pointerleave', () => this.zoom(pane, false))
    }
    const filter = this.el.querySelector('.v3d-filter input')
    filter?.addEventListener('input', () => this.filter())
    this.paint()
  }

  groupTitle(group) {
    const attrs = Object.entries(group.attrs || {}).filter(([k]) => /^data-[a-z0-9-]+$/.test(k)).map(([k, v]) => ` ${k}="${esc(v)}"`).join('')
    const title = `<b>${esc(group.title)}</b>${group.path ? `<small>${esc(group.path)}</small>` : ''}`
    return group.href || attrs ? `<a href="${esc(group.href || '#')}"${attrs}>${title}<i aria-hidden="true">›</i></a>` : `<div>${title}</div>`
  }

  thumb(m) {
    const tris = m.stats?.triangles ? `${num(m.stats.triangles)} tris` : ''
    return `<button type="button" class="v3d-thumb" data-model="${esc(m.id)}" title="${esc([m.label, m.stage, m.note].filter(Boolean).join(' · '))}">
      <span class="v3d-img">${m.thumb ? `<img src="${esc(m.thumb)}" alt="" loading="lazy" decoding="async">` : icon('cube')}<em class="v3d-ab"></em></span>
      <span class="v3d-name">${esc(m.label)}</span>
      <span class="v3d-meta">${m.stage ? `<i class="v3d-stage-tag" data-stage="${esc(m.stage)}">${esc(m.stage)}</i>` : ''}${esc(tris)}</span>
    </button>`
  }

  find(id) { return this.models.find(m => m.id === id) }

  click(event) {
    const t = event.target.closest('button')
    if (!t || !this.el.contains(t)) return
    if (t.dataset.model) {
      const model = this.find(t.dataset.model)
      if (this.comparing && model !== this.current) this.show(model, 1)
      else if (!this.comparing) { this.current = model; this.show(model, 0) }
    } else if (t.dataset.mode) {
      this.mode = t.dataset.mode
      for (const v of this.viewers) v && this.applyMode(v)
      this.paint()
    } else if (t.dataset.stage !== undefined) {
      t.setAttribute('aria-pressed', String(t.getAttribute('aria-pressed') !== 'true'))
      this.filter()
    } else if (t.dataset.act === 'spin') {
      this.spin = !this.spin
      for (const v of this.viewers) v?.setAutoRotate(this.spin)
      this.paint()
    } else if (t.dataset.act === 'reset') {
      for (const v of this.viewers) v?.frame()
    } else if (t.dataset.act === 'compare') {
      this.setCompare(!this.comparing)
    } else if (t.dataset.act === 'expand') {
      this.expand(!this.el.classList.contains('v3d-expanded'))
    }
  }

  filter() {
    const text = (this.el.querySelector('.v3d-filter input')?.value || '').trim().toLowerCase()
    const stages = [...this.el.querySelectorAll('.v3d-filter [data-stage][aria-pressed="true"]')].map(b => b.dataset.stage)
    let any = false
    for (const section of this.el.querySelectorAll('.v3d-group')) {
      const group = this.data.groups[Number(section.dataset.group)]
      let shown = 0
      for (const button of section.querySelectorAll('.v3d-thumb')) {
        const m = this.find(button.dataset.model)
        const words = [m.label, m.stage, m.note, group.title, group.path].join(' ').toLowerCase()
        const ok = (!text || words.includes(text)) && (!stages.length || stages.includes(m.stage))
        button.hidden = !ok
        if (ok) shown++
      }
      section.hidden = !shown
      if (shown) any = true
    }
    this.el.querySelector('.v3d-none').hidden = any
  }

  zoom(pane, on) {
    const v = this.viewers[Number(pane.dataset.pane)]
    if (v) v.controls.enableZoom = on || this.el.classList.contains('v3d-expanded')
  }

  setCompare(on) {
    this.comparing = on
    this.panes[1].hidden = !on
    this.el.classList.toggle('v3d-comparing', on)
    if (on) {
      const next = this.models[(this.models.indexOf(this.current) + 1) % this.models.length]
      this.show(next, 1)
    } else {
      this.loads[1]?.abort()
      this.viewers[1]?.dispose()
      this.viewers[1] = null
      this.shown[1] = null
    }
    this.paint()
  }

  expand(on) {
    this.el.classList.toggle('v3d-expanded', on)
    document.documentElement.classList.toggle('v3d-noscroll', on || !!document.querySelector('.v3d-expanded'))
    for (const v of this.viewers) if (v) v.controls.enableZoom = on
    this.paint()
  }

  applyMode(v) {
    if (this.mode === 'wire' && v.stats?.triangles > 300000) {
      this.say('Drawing the wireframe…')
      requestAnimationFrame(() => setTimeout(() => { v.setMode('wire'); this.say('') }))
    } else v.setMode(this.mode)
  }

  /** Visible: make the view(s) and show what was selected. */
  async wake() {
    clearTimeout(this.releaseTimer)
    if (this.viewers[0] || this.waking) return
    this.waking = true
    try {
      const { ModelViewer } = await core()
      if (!this.el.isConnected) return
      for (const i of this.comparing ? [0, 1] : [0]) this.makeViewer(ModelViewer, i)
      this.show(this.current, 0)
      if (this.comparing && this.shown[1]) this.show(this.shown[1], 1)
    } catch (error) {
      this.say(`The 3D view could not start: ${error.message || error}`, true)
    } finally {
      this.waking = false
    }
  }

  makeViewer(ModelViewer, i) {
    if (this.viewers[i]) return this.viewers[i]
    const v = new ModelViewer(this.panes[i])
    v.controls.enableZoom = this.el.classList.contains('v3d-expanded')
    v.mode = this.mode
    v.onCameraChange = state => { if (this.comparing) this.viewers[1 - i]?.applyCamera(state) }
    v.onAutoRotate = on => { if (!on && this.spin) { this.spin = false; for (const o of this.viewers) if (o && o !== v) o.setAutoRotate(false); this.paint() } }
    v.setAutoRotate(this.spin)
    v.renderer.domElement.addEventListener('webglcontextlost', event => { event.preventDefault(); this.say('The graphics card dropped this view. Click a model to show it again.', true) })
    this.viewers[i] = v
    return v
  }

  /** Hidden for a moment: give the graphics memory back, keep the selection. */
  sleep() {
    clearTimeout(this.releaseTimer)
    this.releaseTimer = setTimeout(() => {
      for (let i = 0; i < 2; i++) { this.loads[i]?.abort(); this.viewers[i]?.dispose(); this.viewers[i] = null }
    }, 1500)
  }

  async show(model, i) {
    if (!model) return
    this.shown[i] = model
    this.paint()
    const { ModelViewer } = await core()
    if (!this.el.isConnected || this.shown[i] !== model) return
    const v = this.makeViewer(ModelViewer, i)
    this.loads[i]?.abort()
    const load = new AbortController()
    this.loads[i] = load
    const size = model.stats?.bytes
    this.say(size ? `Loading ${model.label} (${megabytes(size)})…` : `Loading ${model.label}…`)
    try {
      const data = await fetchModel(model.url, (loaded, total) => {
        if (!load.signal.aborted) this.say(`Loading ${model.label}: ${megabytes(loaded)} of ${megabytes(total)}`)
      }, load.signal)
      if (load.signal.aborted) return
      this.say(`Preparing ${model.label}…`)
      v.mode = this.mode === 'wire' ? 'solid' : this.mode
      v.stats = await v.load(data, model.url, model.rotation)
      if (load.signal.aborted || this.shown[i] !== model) return
      if (this.mode === 'wire') this.applyMode(v)
      if (this.comparing && i === 1 && this.viewers[0]) v.applyCamera(this.viewers[0].cameraState())
      v.setAutoRotate(this.spin)
      model.live = v.stats
      this.say('')
      this.paint()
    } catch (error) {
      if (load.signal.aborted || error.name === 'AbortError') return
      this.say(`${model.label} could not be shown: ${error.message || error}`, true)
    }
  }

  say(text, bad = false) {
    this.status.textContent = text
    this.status.classList.toggle('bad', bad)
    this.status.hidden = !text
  }

  facts(m) {
    const s = { ...m.stats, ...m.live }
    const parts = []
    if (s.triangles) parts.push(`${num(s.triangles)} triangles`)
    // Vertices as the browser counts them (split at UV seams), so only once the model is shown.
    if (m.live?.vertices) parts.push(`${num(m.live.vertices)} vertices`)
    if (s.textureSize) parts.push(`${s.textureSize} px textures`)
    else if (m.live && !s.textured) parts.push(s.vertexColors ? 'vertex colours' : 'no textures')
    if (s.quads) parts.push('quads')
    // An FBX keeps its textures beside it, so its web copy can be the bigger file: name the
    // original only when the copy saves something.
    if (s.bytes) parts.push(`${megabytes(s.bytes)} to load` + (s.originalBytes > s.bytes * 1.5 ? ` (original ${megabytes(s.originalBytes)})` : ''))
    return parts.join(' · ')
  }

  paint() {
    const [a, b] = this.shown
    for (const button of this.el.querySelectorAll('.v3d-thumb')) {
      const id = button.dataset.model
      button.classList.toggle('on', a?.id === id || (this.comparing && b?.id === id))
      button.setAttribute('aria-pressed', String(a?.id === id || (this.comparing && b?.id === id)))
      button.querySelector('.v3d-ab').textContent = this.comparing ? (a?.id === id ? 'A' : b?.id === id ? 'B' : '') : ''
    }
    for (const button of this.el.querySelectorAll('[data-mode]')) button.setAttribute('aria-pressed', String(button.dataset.mode === this.mode))
    this.el.querySelector('[data-act="spin"]')?.setAttribute('aria-pressed', String(this.spin))
    this.el.querySelector('[data-act="compare"]')?.setAttribute('aria-pressed', String(this.comparing))
    const expanded = this.el.classList.contains('v3d-expanded')
    const expand = this.el.querySelector('[data-act="expand"]')
    if (expand) { expand.setAttribute('aria-pressed', String(expanded)); expand.innerHTML = icon(expanded ? 'collapse' : 'expand') }
    this.panes.forEach((pane, i) => {
      const m = this.shown[i]
      pane.querySelector('.v3d-tag').innerHTML = this.comparing && m ? `<b>${i ? 'B' : 'A'}</b> ${esc(m.label)}${m.stage ? ` · ${esc(m.stage)}` : ''}` : ''
    })
    const m = a || this.current
    if (!m) { this.info.innerHTML = ''; return }
    const row = (x, tag) => `<div class="v3d-row">${tag ? `<b class="v3d-ab-tag">${tag}</b>` : ''}<div><strong>${esc(x.label)}</strong>${x.stage ? `<i class="v3d-stage-tag" data-stage="${esc(x.stage)}">${esc(x.stage)}</i>` : ''}${x.group?.title && x.group.title !== x.label ? `<span class="v3d-of">${esc(x.group.title)}</span>` : ''}
      ${x.note ? `<p>${esc(x.note)}</p>` : ''}<small>${esc(this.facts(x))}</small></div>
      ${x.original ? `<a class="v3d-dl" href="${esc(x.original)}" download data-outside title="Download ${esc(decodeURIComponent(x.original.split('/').pop()))}">${icon('download')}<span>${esc(decodeURIComponent(x.original.split('/').pop().split('.').pop().toUpperCase()))}</span></a>` : ''}</div>`
    this.info.innerHTML = row(m, this.comparing ? 'A' : '') + (this.comparing && b ? row(b, 'B') : '')
  }

  destroy() {
    clearTimeout(this.releaseTimer)
    for (let i = 0; i < 2; i++) { this.loads[i]?.abort(); this.viewers[i]?.dispose(); this.viewers[i] = null }
    if (this.el.classList.contains('v3d-expanded')) this.expand(false)
    visibility?.unobserve(this.el)
    shelves.delete(this.el)
  }
}

/** Mount one shelf. `data` is optional; without it the element's JSON or data-src is read. */
export async function mount(element, data) {
  if (shelves.has(element) || element.dataset.v3dMounting) return shelves.get(element)
  element.dataset.v3dMounting = '1'
  try {
    // The element's JSON is replaced by the shelf, so keep the data for a later mount.
    const shelfData = data ? normalise(data) : element.v3dData || await readData(element)
    element.v3dData = shelfData
    if (!shelfData.models.length) { element.innerHTML = '<p class="v3d-empty">No models yet.</p>'; return null }
    const shelf = new Shelf(element, shelfData)
    shelves.set(element, shelf)
    visibility ||= new IntersectionObserver(entries => {
      for (const entry of entries) {
        const s = shelves.get(entry.target)
        if (!s) continue
        if (entry.isIntersecting) s.wake()
        else s.sleep()
      }
    }, { rootMargin: '300px 0px' })
    visibility.observe(element)
    return shelf
  } catch (error) {
    element.innerHTML = `<p class="v3d-empty">The models could not be listed: ${esc(error.message || error)}</p>`
    return null
  } finally {
    delete element.dataset.v3dMounting
  }
}

export function mountAll(root = document) {
  const found = root.matches?.('[data-model-shelf]') ? [root] : []
  for (const element of [...found, ...(root.querySelectorAll?.('[data-model-shelf]') || [])]) mount(element)
}

window.addEventListener('keydown', event => {
  if (event.key !== 'Escape') return
  const open = document.querySelector('.v3d-expanded')
  if (!open) return
  event.preventDefault()
  event.stopImmediatePropagation()
  shelves.get(open)?.expand(false)
}, true)

new MutationObserver(records => {
  for (const record of records) {
    for (const node of record.addedNodes) if (node.nodeType === 1) mountAll(node)
    for (const node of record.removedNodes) {
      if (node.nodeType !== 1) continue
      for (const [element, shelf] of shelves) if (!element.isConnected && (node === element || node.contains(element))) shelf.destroy()
    }
  }
}).observe(document.documentElement, { childList: true, subtree: true })

/**
 * The model point under a screen position on one of a shelf's views, for notes that point at a
 * model: {id, label, stage, url, point, camera}, or null when nothing is there.
 */
export function pick(canvas, clientX, clientY) {
  const shelf = shelves.get(canvas?.closest?.('[data-model-shelf]'))
  const i = shelf ? shelf.viewers.findIndex(v => v?.renderer.domElement === canvas) : -1
  const viewer = shelf?.viewers[i], model = shelf?.shown[i]
  const point = viewer && model ? viewer.pick(clientX, clientY) : null
  if (!point) return null
  return { id: model.id, label: model.label, stage: model.stage || '', url: model.original || model.url, point, camera: viewer.cameraState() }
}

window.viewer3d = { mount, mountAll, pick }
mountAll()
