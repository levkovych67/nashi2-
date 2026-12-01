import { useState } from 'react'
import type { components } from '../../api/types.gen'
import { useCopy } from '../../core/i18n/copy'
import { mainDiscipline } from '../../core/musician/kind'
import { groupLinks, isSafeHttpUrl } from '../../core/musician/view'
import { ExternalLink, hostOf } from './ExternalLink'
import { MusicianAudio } from './MusicianAudio'
import { WorksList } from './WorksList'
import { YouTubeEmbed } from './YouTubeEmbed'
import './musician.css'

type Musician = components['schemas']['MusicianDetails']

const VIDEOS_SHOWN = 4

/**
 * Fragment player, clips, works by type (D-140), and the video block (embeds load on click; the YouTube channel and other
 * video links). «Музичні матеріали» for an artist whose main discipline is music, «Твори й матеріали» for the others.
 */
export function MaterialsSection({ musician }: { musician: Musician }) {
  const t = useCopy()
  const [allVideos, setAllVideos] = useState(false)
  const { clips, works, videos } = musician.materials
  const music = mainDiscipline(musician.disciplines) === 'MUSIC'
  const channel = isSafeHttpUrl(musician.youtubeChannelUrl) ? musician.youtubeChannelUrl : null
  const videoLinks = groupLinks(musician.links).VIDEO.filter((l) => l.url !== channel)
  const shownVideos = allVideos ? videos : videos.slice(0, VIDEOS_SHOWN)
  const hasVideoBlock = videos.length > 0 || channel !== null || videoLinks.some((l) => isSafeHttpUrl(l.url))
  return (
    <section className="n-card n-musician__section" data-testid="musician-materials" aria-labelledby="musician-materials-title">
      <h2 id="musician-materials-title">{t(music ? 'musician.materials' : 'musician.materialsOther')}</h2>
      {/* «Фрагмента немає» is for music; an artist of another discipline without a fragment has no player at all */}
      {(music || musician.hasAudio) && <MusicianAudio musicianId={musician.id} hasAudio={musician.hasAudio} />}
      {clips.length > 0 && (
        <ul className="n-musician__list">
          {clips.map((c) => (
            <li key={c.clipId}>
              <strong>{c.title}</strong> · {t('musician.clipDuration', { sec: c.durationSec })}
            </li>
          ))}
        </ul>
      )}
      {works.length > 0 && <WorksList works={works} />}
      {hasVideoBlock && (
        <div data-testid="musician-youtube">
          <h3>{t('musician.videos')}</h3>
          {shownVideos.map((v) => (
            <YouTubeEmbed key={v.youtubeId} youtubeId={v.youtubeId} title={v.title} />
          ))}
          {shownVideos.length < videos.length && (
            <button type="button" className="n-button n-button--compact" onClick={() => setAllVideos(true)}>
              {t('musician.videos.showMore', { count: videos.length - shownVideos.length })}
            </button>
          )}
          <ul className="n-musician__links">
            {channel && (
              <li>
                <ExternalLink href={channel}>{t('musician.youtubeChannel')}</ExternalLink>
              </li>
            )}
            {videoLinks.map((l) => (
              <li key={l.url}>
                <ExternalLink href={l.url}>{l.platform === 'OTHER' ? hostOf(l.url) : t(`musician.platform.${l.platform}`)}</ExternalLink>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}
