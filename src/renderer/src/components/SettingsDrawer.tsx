import { X } from 'lucide-react'
import type { FontKey, ThemeId } from '@shared/types'
import { FONT_LABELS, FONT_STACKS, THEME_PREVIEW } from '@/lib/theme'
import { useApp } from '@/store'
import { IconButton, Segmented, Slider } from './ui'

const heading = 'mb-3 text-sm font-medium'

export function SettingsDrawer() {
  const open = useApp((s) => s.settingsOpen)
  const s = useApp((st) => st.settings)
  const set = useApp((st) => st.setSettings)

  return (
    <aside
      inert={!open}
      aria-label="Reading settings"
      className={`absolute inset-y-0 right-0 z-20 flex w-80 flex-col border-l border-line bg-bg shadow-lg transition-transform duration-200 ${open ? 'translate-x-0' : 'translate-x-full'}`}
    >
      <div className="flex items-center justify-between border-b border-line py-2 pr-2 pl-4">
        <h2 className="text-sm font-medium">Reading settings</h2>
        <IconButton label="Close settings" onClick={() => useApp.setState({ settingsOpen: false })}>
          <X className="size-4" />
        </IconButton>
      </div>

      <div className="min-h-0 flex-1 space-y-7 overflow-y-auto p-4">
        <section>
          <h3 className={heading}>Theme</h3>
          <div className="grid grid-cols-5 gap-2">
            {(Object.keys(THEME_PREVIEW) as Exclude<ThemeId, 'custom'>[]).map((id) => {
              const t = THEME_PREVIEW[id]
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={s.theme === id}
                  onClick={() => set({ theme: id })}
                  className={`flex flex-col items-center gap-1 rounded-md border p-1.5 text-xs ${s.theme === id ? 'border-accent' : 'border-line'}`}
                >
                  <span className="font-reading grid h-9 w-full place-items-center rounded text-base" style={{ background: t.bg, color: t.fg }}>Aa</span>
                  {t.label}
                </button>
              )
            })}
            <button
              type="button"
              aria-pressed={s.theme === 'custom'}
              onClick={() => set({ theme: 'custom' })}
              className={`flex flex-col items-center gap-1 rounded-md border p-1.5 text-xs ${s.theme === 'custom' ? 'border-accent' : 'border-line'}`}
            >
              <span className="font-reading grid h-9 w-full place-items-center rounded text-base" style={{ background: s.customBackground, color: s.customText }}>Aa</span>
              Custom
            </button>
          </div>
          {s.theme === 'custom' && (
            <div className="mt-3 grid grid-cols-2 gap-3 text-[13px]">
              <label className="flex items-center justify-between gap-2">
                Background
                <input type="color" value={s.customBackground} onChange={(e) => set({ customBackground: e.target.value })} className="h-7 w-10 cursor-pointer rounded border border-line bg-transparent" />
              </label>
              <label className="flex items-center justify-between gap-2">
                Text
                <input type="color" value={s.customText} onChange={(e) => set({ customText: e.target.value })} className="h-7 w-10 cursor-pointer rounded border border-line bg-transparent" />
              </label>
            </div>
          )}
        </section>

        <section className="space-y-4">
          <h3 className={heading}>Text</h3>
          <div>
            <span className="mb-1.5 block text-[13px]">Font</span>
            <div className="grid grid-cols-2 gap-2">
              {(Object.keys(FONT_LABELS) as FontKey[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={s.fontFamily === key}
                  onClick={() => set({ fontFamily: key })}
                  style={{ fontFamily: FONT_STACKS[key] }}
                  className={`rounded-md border px-2 py-1.5 text-sm ${s.fontFamily === key ? 'border-accent' : 'border-line hover:bg-surface'}`}
                >
                  {FONT_LABELS[key]}
                </button>
              ))}
            </div>
          </div>
          <Slider label="Size" value={s.fontSize} min={14} max={34} step={1} format={(v) => `${v} px`} onChange={(v) => set({ fontSize: v })} />
          <Slider label="Line height" value={s.lineHeight} min={1.2} max={2.2} step={0.05} format={(v) => v.toFixed(2)} onChange={(v) => set({ lineHeight: v })} />
          <Slider label="Paragraph spacing" value={s.paragraphSpacing} min={0} max={2} step={0.1} format={(v) => `${v.toFixed(1)} em`} onChange={(v) => set({ paragraphSpacing: v })} />
          <Slider label="Text width" value={s.marginWidth} min={480} max={1100} step={20} format={(v) => `${v} px`} onChange={(v) => set({ marginWidth: v })} />
          <div className="flex items-center justify-between text-[13px]">
            Alignment
            <Segmented label="Alignment" value={s.textAlign} onChange={(v) => set({ textAlign: v })} options={[{ value: 'left', label: 'Left' }, { value: 'justify', label: 'Justified' }]} />
          </div>
        </section>

        <section>
          <h3 className={heading}>Page layout</h3>
          <Segmented label="Page layout" value={s.layout} onChange={(v) => set({ layout: v })} options={[{ value: 'scroll', label: 'Continuous scroll' }, { value: 'paged', label: 'Paginated' }]} />
        </section>
      </div>
    </aside>
  )
}
