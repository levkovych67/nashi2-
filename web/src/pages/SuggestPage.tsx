import { useLocation, useNavigate } from 'react-router-dom'
import type { SuggestState } from '../ui/suggest/suggestClose'
import { SuggestWindow } from '../ui/suggest/SuggestWindow'

/**
 * /suggest (D-122): the suggestion window over the map. A child route of the map, so the map under it stays mounted
 * while the window opens and closes. Closing goes back to the map: Back when the «+» opened it from the map (its
 * camera, filters and history entry as they were), else a replace to the map (a deep link, the About page's call to
 * action).
 */
export default function SuggestPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const overMap = (location.state as SuggestState | null)?.overMap === true
  const leave = () => {
    if (overMap) navigate(-1)
    else navigate({ pathname: '/', search: location.search }, { replace: true })
  }
  return <SuggestWindow onClose={leave} />
}
