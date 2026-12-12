/**
 * Field, card and option builders for the icon & splash studio view.
 *
 * Extracted verbatim from iconSplashViewHtml.ts so the studio's markup keeps one
 * owner per concern: this file builds the repeated pieces, the view file lays
 * them out. Nothing here holds state.
 */
export const IMAGE_ACCEPT = 'image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp';

export function splashPreviewCard(kind: string, title: string, detail: string): string {
  return `
    <article class="is-splash-preview-card">
        <div class="is-phone-preview">
            <span class="is-phone-speaker" aria-hidden="true"></span>
            <canvas data-splash-preview="${kind}" width="270" height="585" aria-label="${title} splash preview"></canvas>
        </div>
        <div class="is-launcher-meta"><strong>${title}</strong><span>${detail}</span></div>
    </article>`;
}

/**
 * Renders one flutter_native_splash option as a labelled control. `data-splash-key`
 * is the exact YAML key, so the webview can serialize every field without a lookup table.
 * `hint` renders a short line under the control; `tooltip` renders an (i) affordance
 * carrying the longer "what it does + default" explanation.
 */
export function splashOptionField(spec: {
  key: string;
  label: string;
  kind: 'text' | 'color' | 'number' | 'path' | 'select' | 'checkbox' | 'list';
  options?: Array<{ value: string; label: string }>;
  placeholder?: string;
  hint?: string;
  tooltip?: string;
  min?: number;
  max?: number;
  checked?: boolean;
}): string {
  const id = `splashOpt_${spec.key}`;
  const hint = spec.hint ? `<span class="is-opt-hint">${spec.hint}</span>` : '';
  const tip = spec.tooltip ? optTip(spec.tooltip) : '';
  const label = `<span class="is-opt-label">${spec.label}${tip}</span>`;
  let control: string;
  if (spec.kind === 'checkbox') {
    control = `<input type="checkbox" id="${id}" data-splash-key="${spec.key}" data-splash-kind="bool"${spec.checked ? ' checked' : ''}>`;
    return `<label class="is-opt-check">${control}<span>${spec.label}${tip}</span>${hint}</label>`;
  }
  if (spec.kind === 'select') {
    const opts = (spec.options || []).map(o => `<option value="${o.value}">${o.label}</option>`).join('');
    control = `<select id="${id}" data-splash-key="${spec.key}" data-splash-kind="string">${opts}</select>`;
  } else if (spec.kind === 'color') {
    control = `<span class="is-opt-color"><input type="color" id="${id}" data-splash-key="${spec.key}" data-splash-kind="color" value="#FFFFFF">` +
      `<input type="text" class="mono" data-splash-for="${spec.key}" maxlength="7" placeholder="${spec.placeholder || '#RRGGBB'}"></span>`;
  } else if (spec.kind === 'number') {
    control = `<input type="number" id="${id}" data-splash-key="${spec.key}" data-splash-kind="number"${spec.min !== undefined ? ` min="${spec.min}"` : ''}${spec.max !== undefined ? ` max="${spec.max}"` : ''} placeholder="${spec.placeholder || ''}">`;
  } else if (spec.kind === 'list') {
    control = `<textarea id="${id}" data-splash-key="${spec.key}" data-splash-kind="list" rows="2" placeholder="${spec.placeholder || ''}"></textarea>`;
  } else {
    control = `<input type="text" id="${id}" data-splash-key="${spec.key}" data-splash-kind="string" class="mono" placeholder="${spec.placeholder || ''}">`;
  }
  return `<label class="is-opt-field">${label}${control}${hint}</label>`;
}

/** Small (i) affordance that reveals a field's purpose and default on hover/focus. */
export function optTip(text: string): string {
  const escaped = text.replace(/"/g, '&quot;');
  return `<i class="is-opt-tip" role="note" tabindex="0" data-tip="${escaped}" title="${escaped}" aria-label="${escaped}">i</i>`;
}

/**
 * Builds the 24 per-platform override fields (colour / background / logo / branding,
 * light + dark, for Android, iOS and Web) from a compact table so each one still
 * carries a label, hint and tooltip without a wall of duplicated calls.
 */
export function platformOverrideFields(): string {
  const platforms: Array<{ suffix: string; name: string }> = [
    { suffix: 'android', name: 'Android' },
    { suffix: 'ios', name: 'iOS' },
    { suffix: 'web', name: 'Web' }
  ];
  const kinds: Array<{
    prefix: string;
    label: string;
    kind: 'color' | 'path';
    hint: string;
    tooltip: (name: string, dark: boolean) => string;
  }> = [
    {
      prefix: 'color',
      label: 'Color',
      kind: 'color',
      hint: 'Overrides the base background colour.',
      tooltip: (n, d) => `${n} background colour${d ? ' in dark mode' : ''}, replacing the general value on this platform only. Default: the general background color.`
    },
    {
      prefix: 'background_image',
      label: 'Background',
      kind: 'path',
      hint: 'Full-screen layer for this platform.',
      tooltip: (n, d) => `${n} full-screen background image${d ? ' in dark mode' : ''}. Default: the general background_image.`
    },
    {
      prefix: 'image',
      label: 'Logo',
      kind: 'path',
      hint: 'Centred artwork for this platform.',
      tooltip: (n, d) => `${n} centred logo image${d ? ' in dark mode' : ''}. Default: the general image.`
    },
    {
      prefix: 'branding',
      label: 'Branding',
      kind: 'path',
      hint: 'Edge image for this platform.',
      tooltip: (n, d) => `${n} branding image${d ? ' in dark mode' : ''}. Default: the general branding image.`
    }
  ];
  const out: string[] = [];
  for (const kind of kinds) {
    for (const platform of platforms) {
      for (const dark of [false, true]) {
        const key = `${kind.prefix}${dark ? '_dark' : ''}_${platform.suffix}`;
        const label = `${kind.label}${dark ? ' dark' : ''} — ${platform.name}`;
        out.push(splashOptionField({
          key,
          label,
          kind: kind.kind,
          hint: kind.hint,
          tooltip: kind.tooltip(platform.name, dark)
        }));
      }
    }
  }
  return out.join('');
}

export function splashOptionGroup(spec: {
  id: string;
  title: string;
  detail: string;
  fields: string;
  open?: boolean;
}): string {
  return `
    <details class="is-opt-group" id="${spec.id}"${spec.open ? ' open' : ''}>
        <summary><span>${spec.title}</span><span class="is-opt-count"></span></summary>
        <p class="is-opt-detail">${spec.detail}</p>
        <div class="is-opt-grid">${spec.fields}</div>
    </details>`;
}

/**
 * Renders one flutter_launcher_icons option as a labelled control. `data-licon-key`
 * is the exact YAML key (dotted for `web`/`windows`/`macos` sub-blocks), so the
 * webview can serialize every field without a lookup table. Reuses the `.is-opt-*`
 * styling shared with the splash options panel. `hint` adds a short line under the
 * control; `tooltip` adds an (i) affordance with the fuller purpose + default.
 */
export function iconOptionField(spec: {
  key: string;
  label: string;
  kind: 'text' | 'color' | 'number' | 'path' | 'checkbox';
  placeholder?: string;
  hint?: string;
  tooltip?: string;
  min?: number;
  max?: number;
  checked?: boolean;
}): string {
  const id = `liconOpt_${spec.key}`;
  const hint = spec.hint ? `<span class="is-opt-hint">${spec.hint}</span>` : '';
  const tip = spec.tooltip ? optTip(spec.tooltip) : '';
  const label = `<span class="is-opt-label">${spec.label}${tip}</span>`;
  let control: string;
  if (spec.kind === 'checkbox') {
    control = `<input type="checkbox" id="${id}" data-licon-key="${spec.key}" data-licon-kind="bool"${spec.checked ? ' checked' : ''}>`;
    return `<label class="is-opt-check">${control}<span>${spec.label}${tip}</span>${hint}</label>`;
  }
  if (spec.kind === 'color') {
    control = `<span class="is-opt-color"><input type="color" id="${id}" data-licon-key="${spec.key}" data-licon-kind="color" value="#121212">` +
      `<input type="text" class="mono" data-licon-for="${spec.key}" maxlength="7" placeholder="${spec.placeholder || '#RRGGBB'}"></span>`;
  } else if (spec.kind === 'number') {
    control = `<input type="number" id="${id}" data-licon-key="${spec.key}" data-licon-kind="number"${spec.min !== undefined ? ` min="${spec.min}"` : ''}${spec.max !== undefined ? ` max="${spec.max}"` : ''} placeholder="${spec.placeholder || ''}">`;
  } else {
    control = `<input type="text" id="${id}" data-licon-key="${spec.key}" data-licon-kind="string" class="mono" placeholder="${spec.placeholder || ''}">`;
  }
  return `<label class="is-opt-field">${label}${control}${hint}</label>`;
}

export function iconOptionGroup(spec: {
  id: string;
  title: string;
  detail: string;
  fields: string;
  open?: boolean;
}): string {
  return `
    <details class="is-opt-group" id="${spec.id}"${spec.open ? ' open' : ''}>
        <summary><span>${spec.title}</span><span class="is-opt-count"></span></summary>
        <p class="is-opt-detail">${spec.detail}</p>
        <div class="is-opt-grid">${spec.fields}</div>
    </details>`;
}


export function previewCard(mask: string, title: string, detail: string): string {
  const platform = mask === 'macos' ? 'macos'
    : mask === 'windows' ? 'windows'
    : mask === 'web' || mask === 'web-maskable' ? 'web'
    : mask === 'ios' ? 'ios'
    : mask === 'legacy' ? 'legacy'
    : 'android';
  return `
    <article class="is-launcher-card" data-launcher="${mask}" data-launcher-platform="${platform}">
        <div class="is-home-screen is-wallpaper-dark">
            <div class="is-neighbor-icons" aria-hidden="true"><span></span><span></span><span></span></div>
            <canvas class="is-launcher-canvas" data-icon-preview="${mask}" width="144" height="144" aria-label="${title} icon preview"></canvas>
            <span class="is-app-label">Your App</span>
        </div>
        <div class="is-launcher-meta"><strong>${title}</strong><span>${detail}</span></div>
    </article>`;
}
