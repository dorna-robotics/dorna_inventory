import { createRoot } from 'react-dom/client'
import App from './App'
import { StoreProvider } from './lib/store'
import { registerUpdates } from './lib/updates'
import './styles.css'

// iPhones slide the keyboard over the page instead of shrinking it, so size the app to what's visible.
const vv = window.visualViewport
if (vv) {
  const full: Record<number, number> = {} // tallest the page has been at each width, i.e. with no keyboard
  const fit = () => {
    const w = Math.round(vv.width)
    if (vv.scale === 1) full[w] = Math.max(full[w] ?? 0, vv.height)
    const s = document.documentElement.style
    s.setProperty('--h', `${vv.height}px`)
    document.documentElement.classList.toggle('typing', vv.scale === 1 && full[w] - vv.height > 140 && isField(document.activeElement))
    if (vv.scale === 1) window.scrollTo(0, 0)
  }
  const isField = (e: Element | null) => !!e && e.matches('input:not([type=checkbox]):not([type=radio]), textarea')
  vv.addEventListener('resize', fit)
  vv.addEventListener('scroll', fit)
  addEventListener('focusout', () => setTimeout(fit, 60))
  addEventListener('focusin', (e) => {
    fit()
    const el = e.target as Element
    // Once the keyboard is up, bring the box being typed in above it.
    if (isField(el)) setTimeout(() => el.scrollIntoView({ block: 'nearest' }), 350)
  })
  // Tapping a form's button keeps the keyboard up until the tap is done, so the button can't move out from under it.
  addEventListener('mousedown', (e) => {
    if (isField(document.activeElement) && (e.target as Element).closest('dialog button, form button, .or > button')) e.preventDefault()
  })
  fit()
}

createRoot(document.getElementById('root')!).render(
  <StoreProvider>
    <App />
  </StoreProvider>
)
void registerUpdates()
