import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { SEARCH_SIZE, useMusicianSearch } from '../../api/queries'
import type { components } from '../../api/types.gen'
import { useDesign } from '../../core/design/config'
import { useCopy } from '../../core/i18n/copy'
import { artistKind } from '../../core/musician/kind'
import { highlightName, normalizeName, searchWords } from '../../core/search/nameSearch'
import type { SuggestState } from '../suggest/suggestClose'
import { resolveVariant } from '../variants'
import { CrossIcon, SearchIcon } from './mapIcons'
import type { PinSkinProps } from './variants/AvatarRing'

type Item = components['schemas']['MusicianListItem']

/** The pause after the last letter before the search goes to the API. */
const DEBOUNCE_MS = 200
/** The least room the list keeps for itself, however little of the screen the keyboard leaves. */
const MIN_ROOM = 120

interface Shown {
  /** The normalized query these names answer. */
  query: string
  items: Item[]
  total: number
}

/**
 * The search by name over the map (D-175): a round 44 × 44 magnifier left of ▶. A press draws it out to the left into
 * a field (the magnifier turns into the × that closes it) and puts the cursor there. From two letters on, the names
 * with every word of the query are listed under the field, the most relevant first (GET /musicians?q=…&sort=RELEVANCE),
 * each with its pin's portrait, the found letters stronger, and what the artist is and where from. Choosing one (a
 * press, or ↑/↓ and Enter; Enter alone takes the first) closes the search and opens the artist the way «Останні» does:
 * the map's own ?musician= flies to the pin and opens the profile window. ×, Escape and a press anywhere else close it.
 */
export function MapSearch() {
  const t = useCopy()
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [query, setQuery] = useState('')
  const [shown, setShown] = useState<Shown | null>(null)
  const [active, setActive] = useState(-1)
  const root = useRef<HTMLDivElement>(null)
  const toggle = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const id = useId()
  const listId = `${id}-list`
  const optionId = (i: number) => `${id}-option-${i}`
  const { search: mapQuery } = useLocation()
  const [, setSearchParams] = useSearchParams()
  const Skin = resolveVariant<PinSkinProps>('map.pin', useDesign())

  const typed = normalizeName(text)
  const ready = typed.length >= 2
  // the query follows the typing after a pause; a field too short to search stops it at once
  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(ready ? typed : ''), ready ? DEBOUNCE_MS : 0)
    return () => window.clearTimeout(timer)
  }, [typed, ready])
  const search = useMusicianSearch(query)
  // the names stay as they were while the next ones load, so the list does not blink at every letter
  useEffect(() => {
    if (!search.data || !query) return
    setShown({ query, items: search.data.items, total: search.data.totalItems })
    setActive(-1)
  }, [search.data, query])
  useEffect(() => {
    if (!ready) setShown(null)
  }, [ready])

  /** The names on screen answer exactly what is typed. */
  const current = shown !== null && shown.query === typed
  const busy = ready && (query !== typed || search.isFetching)
  const failed = ready && !busy && search.isError
  // a failed search does not leave the names of the one before it on screen as if they were its answer
  const items = ready && shown && !failed ? shown.items : []

  const close = (refocus: boolean) => {
    setOpen(false)
    setText('')
    setQuery('')
    setShown(null)
    setActive(-1)
    if (refocus) toggle.current?.focus()
  }

  // a press anywhere else closes the search, as it closes the «i»'s hint
  useEffect(() => {
    if (!open) return
    const onPointer = (e: PointerEvent) => {
      if (e.target instanceof Node && root.current?.contains(e.target)) return
      close(false)
    }
    document.addEventListener('pointerdown', onPointer, true)
    return () => document.removeEventListener('pointerdown', onPointer, true)
  }, [open])

  // The list never goes under the on-screen keyboard: its height is what the visible part of the page has left below
  // the field (the keyboard shrinks the visual viewport, not the page).
  const panelShown = open && typed.length > 0
  useEffect(() => {
    const el = panel.current
    if (!panelShown || !el) return
    const view = window.visualViewport
    const fit = () => {
      const bottom = view ? view.offsetTop + view.height : window.innerHeight
      const room = bottom - el.getBoundingClientRect().top - 12
      el.style.setProperty('--n-search-room', `${Math.max(MIN_ROOM, Math.round(room))}px`)
    }
    fit()
    view?.addEventListener('resize', fit)
    view?.addEventListener('scroll', fit)
    window.addEventListener('resize', fit)
    return () => {
      view?.removeEventListener('resize', fit)
      view?.removeEventListener('scroll', fit)
      window.removeEventListener('resize', fit)
    }
  }, [panelShown])

  // the option the arrows chose stays in view
  useEffect(() => {
    if (active >= 0) document.getElementById(optionId(active))?.scrollIntoView?.({ block: 'nearest' })
  }, [active])

  const pick = (m: Item) => {
    close(false)
    // the map's own ?musician= flies to the pin and opens the profile window, then drops the parameter
    setSearchParams(
      (sp) => {
        sp.set('musician', m.slug)
        return sp
      },
      { replace: true },
    )
  }

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      // this Escape closes the search, not the window or the sheet behind it
      e.preventDefault()
      e.stopPropagation()
      close(true)
      return
    }
    if (items.length === 0 || e.nativeEvent.isComposing) return
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActive((i) => (i + 1) % items.length)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((i) => (i <= 0 ? items.length - 1 : i - 1))
    } else if (e.key === 'Enter' && current) {
      // not while older names are still on screen: Enter must not open what the query no longer asks for
      e.preventDefault()
      pick(items[Math.max(active, 0)]!)
    }
  }

  const label = t(open ? 'search.close' : 'search.open')
  const words = searchWords(text)
  const listed = items.length > 0
  // one live region for every state; with the names on screen it only speaks (their count), it does not show
  const status = !ready
    ? t('search.hint')
    : listed
      ? current && !busy
        ? t('search.count', { count: shown?.total ?? 0 })
        : ''
      : failed
        ? t('search.error')
        : current && !busy
          ? t('search.empty', { query: text.trim() })
          : t('search.searching')
  const nothing = ready && !listed && !failed && current && !busy

  return (
    <div
      ref={root}
      className="n-search"
      role="search"
      data-open={open || undefined}
      data-testid="map-search"
      onBlur={(e) => {
        // the focus went to another control (Tab): the search is over. A keyboard put away on a phone is not that.
        if (open && e.relatedTarget instanceof Node && !root.current?.contains(e.relatedTarget)) close(false)
      }}
    >
      <div className="n-search__pill">
        {open && (
          <input
            // the press that opened the field is a wish to type in it
            autoFocus
            className="n-search__input"
            data-testid="search-input"
            type="text"
            inputMode="search"
            enterKeyHint="search"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            maxLength={80}
            role="combobox"
            aria-label={t('search.label')}
            aria-autocomplete="list"
            aria-expanded={listed}
            aria-controls={listed ? listId : undefined}
            aria-activedescendant={listed && active >= 0 ? optionId(active) : undefined}
            placeholder={t('search.placeholder')}
            value={text}
            onChange={(e) => {
              setText(e.target.value)
              setActive(-1)
            }}
            onKeyDown={onKeyDown}
          />
        )}
        <button
          ref={toggle}
          type="button"
          className="n-button n-button--icon n-map-icon n-search__toggle"
          data-testid="search-toggle"
          aria-label={label}
          title={label}
          aria-expanded={open}
          onClick={() => (open ? close(true) : setOpen(true))}
        >
          <SearchIcon />
          <CrossIcon />
        </button>
      </div>
      {panelShown && (
        // a press on the list must not take the cursor out of the field (the keyboard would go away under the finger)
        <div ref={panel} className="n-search__panel" data-testid="search-panel" onMouseDown={(e) => e.preventDefault()}>
          {listed && (
            <ul id={listId} role="listbox" aria-label={t('search.results')} aria-busy={busy || undefined} className="n-search__list">
              {items.map((m, i) => (
                <li
                  key={m.id}
                  id={optionId(i)}
                  role="option"
                  aria-selected={i === active}
                  className="n-search__option"
                  data-testid="search-option"
                  data-slug={m.slug}
                  onClick={() => pick(m)}
                >
                  {Skin && <Skin name={m.name} thumbUrl={m.thumbUrl} hasAudio={m.hasAudio} playing={false} selected={false} />}
                  <span className="n-search__body">
                    <span className="n-search__name">
                      {highlightName(m.name, words).map((part, k) =>
                        part.match ? <mark key={k}>{part.text}</mark> : <span key={k}>{part.text}</span>,
                      )}
                    </span>
                    <span className="n-search__text">{[artistKind(m, t), m.placeName].filter(Boolean).join(' · ')}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
          {listed && shown && shown.total > items.length && (
            <p className="n-search__more" data-testid="search-more">
              {t('search.more', { shown: Math.min(items.length, SEARCH_SIZE), total: shown.total })}
            </p>
          )}
          <p role="status" className="n-search__status" data-quiet={listed || undefined} data-testid="search-status">
            {status}
          </p>
          {failed && !listed && (
            <button type="button" className="n-button n-button--compact n-search__action" onClick={() => void search.refetch()}>
              {t('errors.retry')}
            </button>
          )}
          {nothing && (
            <Link
              to={{ pathname: '/suggest', search: mapQuery }}
              state={{ overMap: true } satisfies SuggestState}
              className="n-button n-button--compact n-search__action"
              data-testid="search-suggest"
              onClick={() => close(false)}
            >
              {t('search.suggest')}
            </Link>
          )}
        </div>
      )}
    </div>
  )
}
