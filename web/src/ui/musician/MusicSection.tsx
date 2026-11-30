import type { components } from '../../api/types.gen'
import { useCopy } from '../../core/i18n/copy'
import { MusicEmbed } from './MusicEmbed'
import './musician.css'

/** Official players of the musician's releases (D-72); empty list renders nothing. */
export function MusicSection({ music }: { music: components['schemas']['MusicEmbed'][] }) {
  const t = useCopy()
  if (music.length === 0) return null
  return (
    <section className="n-card n-musician__section" data-testid="musician-music" aria-labelledby="musician-music-title">
      <h2 id="musician-music-title">{t('musician.music.title')}</h2>
      <ul className="n-musician__music">
        {music.map((embed) => (
          <MusicEmbed key={`${embed.provider}:${embed.kind}:${embed.externalId}`} embed={embed} />
        ))}
      </ul>
    </section>
  )
}
