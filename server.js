import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'

const types = { html: 'text/html', css: 'text/css', js: 'text/javascript' }
const port = Number(process.env.PORT || 4173)
createServer(async (req, res) => {
  const path = req.url.split('?')[0]
  const file = path === '/' ? 'index.html' : path.slice(1)
  if (!/^(index\.html|style\.css|src\/[a-z-]+\.js)$/.test(file)) return res.writeHead(404).end()
  try {
    const data = await readFile(new URL(file, import.meta.url))
    res.writeHead(200, {
      'Content-Type': types[file.split('.').pop()] + '; charset=utf-8',
      'Cache-Control': 'no-store',
    })
    res.end(data)
  } catch {
    res.writeHead(404).end()
  }
}).listen(port, '127.0.0.1', () => console.log('Crownless  http://127.0.0.1:' + port))
