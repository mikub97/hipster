import dark from '../../branding/svg/logo-na-ciemne.svg'
import light from '../../branding/svg/logo.svg'

/** Znak z napisem. Wersja na ciemne tło ma kremowy obrys i napis. */
export function Logo({ onDark = false }: { onDark?: boolean }) {
  return (
    <picture class="logo">
      {!onDark && <source srcset={dark} media="(prefers-color-scheme: dark)" />}
      <img src={onDark ? dark : light} alt="Hipster" width="139" height="50" />
    </picture>
  )
}
