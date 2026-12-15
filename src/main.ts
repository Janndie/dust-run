import '@fontsource/oswald/latin-700.css'
import '@fontsource/oswald/cyrillic-600.css'
import '@fontsource/oswald/latin-600.css'
import '@fontsource/russo-one/latin-400.css'
import '@fontsource/russo-one/cyrillic-400.css'
import './ui/game.css'
import { Game } from './engine'
import { View } from './rendering'
const canvas = document.querySelector<HTMLCanvasElement>('#game')!
const context = canvas.getContext('webgl2', { alpha: true, antialias: true })
if (context) {
  const game = new Game(new View(canvas, context))
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault()
    game.stop()
    document.body.innerHTML = '<p>Связь с видеокартой потеряна. Обновите страницу.</p>'
  })
} else {
  document.body.innerHTML =
    '<p>Для DUST//RUN нужен WebGL 2. Включите аппаратное ускорение или откройте игру в другом современном браузере.</p>'
}
