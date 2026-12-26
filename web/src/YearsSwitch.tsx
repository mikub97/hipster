/** Lata są domyślnie ukryte, bo osoba przygotowująca talię często sama potem gra. */
export function YearsSwitch({ show, setShow }: { show: boolean; setShow: (show: boolean) => void }) {
  return (
    <label class="check">
      <input type="checkbox" checked={show} onChange={() => setShow(!show)} /> Pokaż lata
    </label>
  )
}
