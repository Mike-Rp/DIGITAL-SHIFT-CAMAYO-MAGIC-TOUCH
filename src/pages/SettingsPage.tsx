import { Moon, Sun } from 'lucide-react'
import { PageHeading } from '../components/ui/PageHeading'
import { Button } from '../components/ui/Button'
import { useTheme } from '../hooks/useTheme'

export function SettingsPage() {
  const { theme, toggleTheme } = useTheme()
  return <div className="page-content"><PageHeading eyebrow="PREFERENCES" title="Settings" description="Personalize your workspace." /><section className="panel setting-panel"><div><h2>Appearance</h2><p>Choose a comfortable color mode for your workspace.</p></div><Button variant="secondary" onClick={toggleTheme}>{theme === 'light' ? <Moon className="size-4" /> : <Sun className="size-4" />} {theme === 'light' ? 'Use dark mode' : 'Use light mode'}</Button></section></div>
}
