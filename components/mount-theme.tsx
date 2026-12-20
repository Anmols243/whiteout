import * as React from "react"
import { createRoot } from "react-dom/client"
import { DaylightDial, type DaylightDialValue } from "./ui/daylight-dial"

const currentTheme = (): DaylightDialValue =>
  document.documentElement.dataset.theme === "light" ? "light" : "dark"

function ThemeControl() {
  const [value, setValue] = React.useState(currentTheme)
  React.useEffect(() => {
    const fallback = document.getElementById("theme-toggle")
    if (fallback) fallback.hidden = true
    const sync = () => setValue(currentTheme())
    const observer = new MutationObserver(sync)
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] })
    sync()
    return () => {
      observer.disconnect()
      if (fallback) fallback.hidden = false
    }
  }, [])
  return <DaylightDial value={value} onChange={theme => {
    document.dispatchEvent(new CustomEvent("whiteout:theme", { detail: theme }))
    setValue(currentTheme())
  }} />
}

document.addEventListener("DOMContentLoaded", () => {
  const mount = document.getElementById("theme-dial")
  if (mount) createRoot(mount).render(<ThemeControl />)
})
