import {fileURLToPath} from 'node:url'
import {runBackend} from './backend/server.js'

// acdev preserves the source entry's directory in the installed package.
runBackend(fileURLToPath(import.meta.url)).catch((error) => {
  console.error(`Etherpad backend failed to start: ${error.stack || error}`)
  process.exitCode = 1
})
