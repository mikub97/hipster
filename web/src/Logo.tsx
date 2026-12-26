import dark from '../../branding/svg/logo-na-ciemne.svg'
import light from '../../branding/svg/logo.svg'
import tagDark from '../../branding/svg/logo-zolty-tag-na-ciemne.svg'
import tagLight from '../../branding/svg/logo-zolty-tag.svg'

const WIDE = '(min-width: 1101px)'
const DARK = '(prefers-color-scheme: dark)'

/** Znak z napisem, na szerokim ekranie także „by” i żółty tag. Wersja na ciemne tło ma kremowy obrys i napis. */
export function Logo({ onDark = false }: { onDark?: boolean }) {
  return (
    <picture class="logo">
      {!onDark && <source srcset={tagDark} media={`${WIDE} and ${DARK}`} />}
      <source srcset={onDark ? tagDark : tagLight} media={WIDE} />
      {!onDark && <source srcset={dark} media={DARK} />}
      <img src={onDark ? dark : light} alt="Hipster by Wajs" height="50" />
    </picture>
  )
}
