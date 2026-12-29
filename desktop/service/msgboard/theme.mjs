import { readFile } from 'node:fs/promises';

// Runs in the embedded dashboard. Only accept palette values from the desktop
// window that redeemed this board's ticket. No CSS text or links cross the bridge.
function followDesktop(origin) {
  const root = document.documentElement;
  const names = ['bg', 'panel', 'raised', 'text', 'bright', 'muted', 'line', 'accent', 'font'];
  window.addEventListener('message', event => {
    if (event.source !== window.parent || event.origin !== origin || event.data?.type !== 'mrmak:theme') return;
    const { theme, variables } = event.data;
    if (theme !== 'light' && theme !== 'dark') return;
    for (const name of names) {
      const property = '--mak-' + name;
      const value = variables?.[property];
      if (typeof value !== 'string' || value.length > 256 || !CSS.supports(name === 'font' ? 'font-family' : 'color', value)) continue;
      root.style.setProperty(property, value);
    }
    root.dataset.makTheme = theme;
    window.amScheme = theme;
    if (root.dataset.scheme !== theme) window.applyScheme(theme);
  });
}

export async function themeDashboard(html, parent, preference) {
  const scheme = preference === 'light' ? 'light' : 'dark';
  const css = await readFile(new URL('./theme.css', import.meta.url), 'utf8');
  // Use msgboard's hosted appearance mode without replacing its navigation
  // or saving the Workspace palette to the operator's account.
  return html
    .replace('<html lang="en">', '<html lang="en" data-mak-theme="' + scheme + '">')
    .replace('var amScheme = "";', 'var amScheme = document.documentElement.dataset.makTheme;')
    .replace('<body>', '<body class="am-scheme">')
    .replace('Light or dark follows the switch in the top bar while this board is open here.',
      'Colours follow the Mr. Mak window displaying this board.')
    .replace('</head>', () => `<link rel="stylesheet" href="/mak-fonts/fonts.css">
<style>${css}</style>
<script>applyScheme("${scheme}"); (${followDesktop})(${JSON.stringify(new URL(parent).origin)});</script>
</head>`);
}
