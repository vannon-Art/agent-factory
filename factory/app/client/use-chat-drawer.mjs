// Kommando-Spalte als einklappbarer Drawer: in jeder Ansicht ausser dem Chat
// (Graph, Gefaehrten, Beute, Werkstatt ...) startet sie eingeklappt, damit die
// Buehne die Breite bekommt; ein Klick holt sie zurueck. Kein DOM-Zugriff.
import { useEffect, useState } from 'react'

export function useChatDrawer(tab) {
  const [collapsed, setCollapsed] = useState(tab !== 'chat')
  useEffect(() => { setCollapsed(tab !== 'chat') }, [tab])
  const toggle = () => setCollapsed((prev) => !prev)
  return { collapsed, toggle }
}
