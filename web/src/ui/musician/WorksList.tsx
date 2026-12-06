import type { components } from '../../api/types.gen'
import { useFragmentPlayer } from '../../core/audio/useFragmentPlayer'
import { useCopy, type CopyKey } from '../../core/i18n/copy'
import { isSafeHttpUrl } from '../../core/musician/view'
import { PlayIcon, StopIcon } from '../icons'
import { ExternalLink } from './ExternalLink'
import './musician.css'

type Work = components['schemas']['Work']
type Relation = components['schemas']['SubmissionRelation']

/** The works by type, in the order a type first comes (D-140): albums, paintings, books, roles… */
export function worksByType(works: readonly Work[]): [Work['type'], Work[]][] {
  const groups = new Map<Work['type'], Work[]>()
  for (const w of works) groups.set(w.type, [...(groups.get(w.type) ?? []), w])
  return [...groups]
}

/** An address an <img> may load: http(s), or a path of this site (the mocks' fixture pictures). */
const loadable = (url: string | null | undefined): url is string => isSafeHttpUrl(url) || (!!url && /^\/[^/]/.test(url))

/**
 * The picture of a work, when it can be shown: from Commons with its credit, or uploaded with the form (`uploaded`,
 * no credit, D-165), captioned by who gave it.
 */
const pictured = (w: Work) => !!w.image && loadable(w.image.url) && (!!w.image.credit || w.image.uploaded === true)

/** ▶ / ■ of a work's own track; null when the list cannot play (no musician, no such clip). */
interface TrackControl {
  playing(clipId: string): boolean
  toggle(clipId: string): void
}

export interface WorksListProps {
  works: readonly Work[]
  /** The artist, to play a work's own track (`clipId`) as the fragment player does. */
  musicianId?: string
  /** The clips the artist has (`materials.clips`): only a work whose `clipId` is one of them gets ▶. */
  clipIds?: readonly string[]
  /** Who suggested the profile (D-170): the caption of uploaded pictures. */
  submittedBy?: Relation | null
}

/**
 * The artist's works in blocks by type (D-140): a heading per type; a work with a picture (a painting from Commons with
 * its credit, or one uploaded with the profile form, «Надано митцем» / «Надано відвідувачем») as a figure, the rest as
 * a list of title and year linking to the article. A work with its own track (D-165) has ▶, which plays that clip the
 * way the fragment player does.
 */
export function WorksList(props: WorksListProps) {
  const tracks = !!props.musicianId && props.works.some((w) => w.clipId && props.clipIds?.includes(w.clipId))
  return tracks ? <WorksWithTracks {...props} musicianId={props.musicianId!} /> : <WorksView {...props} track={null} />
}

function WorksWithTracks(props: WorksListProps & { musicianId: string }) {
  const { state, playMusician, stop } = useFragmentPlayer()
  const playing = (clipId: string) =>
    state.musicianId === props.musicianId && state.clipId === clipId && (state.status === 'playing' || state.status === 'loading')
  const track: TrackControl = {
    playing,
    toggle: (clipId) => (playing(clipId) ? stop() : playMusician(props.musicianId, clipId)),
  }
  return <WorksView {...props} track={track} />
}

function WorksView({ works, clipIds, submittedBy, track }: WorksListProps & { track: TrackControl | null }) {
  const t = useCopy()
  const uploadedBy = t(`musician.workUploaded.${submittedBy ?? 'unknown'}` as CopyKey)
  const title = (w: Work) => (
    <>
      {track && w.clipId && clipIds?.includes(w.clipId) && <TrackButton work={w} clipId={w.clipId} track={track} />}
      {isSafeHttpUrl(w.url) ? <ExternalLink href={w.url}>{w.title}</ExternalLink> : w.title}
      {w.year ? ` · ${w.year}` : ''}
    </>
  )
  return (
    <div className="n-musician__works" data-testid="musician-works">
      {worksByType(works).map(([type, items]) => {
        const figures = items.filter(pictured)
        const plain = items.filter((w) => !pictured(w))
        return (
          <section key={type} className="n-musician__works-group" data-testid={`works-${type}`} aria-label={t(`musician.works.${type}` as CopyKey)}>
            <h3>{t(`musician.works.${type}` as CopyKey)}</h3>
            {figures.length > 0 && (
              <ul className="n-musician__work-gallery">
                {figures.map((w, i) => {
                  const image = w.image!
                  const credit = image.credit ? [image.credit.author, image.credit.license].filter(Boolean).join(', ') : ''
                  return (
                    <li key={`${w.title}-${i}`}>
                      <figure className="n-musician__work" data-uploaded={image.uploaded === true || undefined}>
                        <img
                          src={loadable(image.thumbUrl) ? image.thumbUrl : image.url}
                          alt={t('musician.workImage', { title: w.title })}
                          loading="lazy"
                          decoding="async"
                          referrerPolicy="no-referrer"
                        />
                        <figcaption>
                          <span className="n-musician__work-title">{title(w)}</span>
                          <small className="n-musician__work-credit" data-testid="work-credit">
                            {!image.credit ? (
                              uploadedBy
                            ) : isSafeHttpUrl(image.credit.sourceUrl) ? (
                              <ExternalLink href={image.credit.sourceUrl}>{credit || t('musician.photoCredit')}</ExternalLink>
                            ) : (
                              credit || t('musician.photoCredit')
                            )}
                          </small>
                        </figcaption>
                      </figure>
                    </li>
                  )
                })}
              </ul>
            )}
            {plain.length > 0 && (
              <ul className="n-musician__list">
                {plain.map((w, i) => (
                  <li key={`${w.title}-${i}`} className={w.clipId && track ? 'n-musician__work-track' : undefined}>
                    {title(w)}
                  </li>
                ))}
              </ul>
            )}
          </section>
        )
      })}
    </div>
  )
}

function TrackButton({ work, clipId, track }: { work: Work; clipId: string; track: TrackControl }) {
  const t = useCopy()
  const on = track.playing(clipId)
  return (
    <button
      type="button"
      className="n-button n-button--icon n-musician__work-play"
      data-testid="work-play"
      data-playing={on || undefined}
      aria-label={t(on ? 'musician.workStop' : 'musician.workPlay', { title: work.title })}
      onClick={() => track.toggle(clipId)}
    >
      {on ? <StopIcon /> : <PlayIcon />}
    </button>
  )
}
