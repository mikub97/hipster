import dark from '../../branding/svg/logo-na-ciemne.svg'
import light from '../../branding/svg/logo.svg'

/** Znak z napisem. Wersja na ciemne tło ma kremowy obrys i napis. */
export function Logo() {
  return (
    <picture class="logo">
      <source srcset={dark} media="(prefers-color-scheme: dark)" />
      <img src={light} alt="Hipster" width="122" height="44" />
    </picture>
  )
}
