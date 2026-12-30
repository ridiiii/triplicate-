// Proves the "no AI inside" rule: fails if an AI SDK, an AI API host or an AI key name appears in the app or its dependencies.
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

const packages = /^(openai|ai|@anthropic-ai\/|@ai-sdk\/|@google\/(genai|generative-ai)|@mistralai\/|cohere-ai|groq-sdk|ollama|replicate|langchain|@langchain\/|@huggingface\/|llamaindex|onnxruntime|@tensorflow\/)/
const code = /api\.(openai|anthropic|mistral|cohere|groq|x)\.(com|ai)|generativelanguage\.googleapis|openrouter\.ai|(OPENAI|ANTHROPIC|GEMINI|MISTRAL|COHERE|GROQ)_API_KEY/i
const problems = []

const lock = JSON.parse(readFileSync('package-lock.json', 'utf8'))
const installed = Object.keys(lock.packages).filter(Boolean).map((key) => key.split('node_modules/').pop())
problems.push(...installed.filter((name) => packages.test(name)).map((name) => `dependency ${name}`))

const files = ['package.json', '.env.example', 'vercel.json', 'render.yaml']
for (const dir of ['server', 'shared', 'web', 'api']) for (const file of readdirSync(dir, { recursive: true, withFileTypes: true })) if (file.isFile()) files.push(path.join(file.parentPath, file.name))
problems.push(...files.filter((file) => code.test(readFileSync(file, 'utf8'))).map((file) => `file ${file}`))

if (problems.length) {
  console.error('AI found inside the app:\n' + problems.join('\n'))
  process.exit(1)
}
console.log(`No AI inside: checked ${installed.length} packages and ${files.length} files.`)
