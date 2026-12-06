import { useState } from 'react'
import type { components } from '../../api/types.gen'
import { useCopy } from '../../core/i18n/copy'
import { mainDiscipline } from '../../core/musician/kind'
import { MusicianAudio } from './MusicianAudio'
import { WorksList } from './WorksList'
import { YouTubeEmbed } from './YouTubeEmbed'
import './musician.css'

type Musician = components['schemas']['MusicianDetails']

const VIDEOS_SHOWN = 4

/**
 * Fragment player, clips, works by type (D-140), and the videos (each loads on click, in the page). «Музичні
 * матеріали» for an artist whose main discipline is music, «Твори й матеріали» for the others. The YouTube channel and
 * the other platform pages are icons of the profile's platform row (D-170), not links here.
 */
export function MaterialsSection({ musician }: { musician: Musician }) {
  const t = useCopy()
  const [allVideos, setAllVideos] = useState(false)
  const { clips, works, videos } = musician.materials
  const music = mainDiscipline(musician.disciplines) === 'MUSIC'
  const shownVideos = allVideos ? videos : videos.slice(0, VIDEOS_SHOWN)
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
      {works.length > 0 && (
        <WorksList works={works} musicianId={musician.id} clipIds={clips.map((c) => c.clipId)} submittedBy={musician.submittedBy} />
      )}
      {videos.length > 0 && (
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
        </div>
      )}
    </section>
  )
}
