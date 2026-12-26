// Every style sheet of the classic version, in the order they were written for. Imported first by
// the layouts of the classic pages; the new world has styles of its own and never loads these.
import '@/app/globals.css'
import '@/app/styles/picker.css'
import '@/app/styles/vivid.css'
import '@/app/styles/plain-auto.css'
import '@/app/styles/plain.css'
import '@/app/styles/terminal-auto.css'
import '@/app/styles/terminal.css'
// the terminal style's font (OFL); browsers fetch the files only when that style uses them
import '@fontsource/jetbrains-mono/400.css'
import '@fontsource/jetbrains-mono/700.css'
// the vivid style's display grotesk and italic serif (OFL), fetched only when vivid shows them
import '@fontsource-variable/inter-tight'
import '@fontsource/playfair-display/cyrillic-600-italic.css'
import '@fontsource/playfair-display/latin-600-italic.css'
