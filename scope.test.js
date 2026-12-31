import {evaluate} from './engine.js'
import test from 'node:test'
import assert from 'node:assert/strict'

test('rates extracted from scoped evidence, never assumed',()=>{
 const doc={url:'https://docs.github.com/example',html:'<p>The rate limit for GITHUB_TOKEN is 900 requests per hour per repository. For requests to resources that belong to a GitHub Enterprise Cloud account, the limit is 11,000 requests per hour per repository.</p>'}
 const query='GITHUB_TOKEN rate limit'
 const general=evaluate({query:'GitHub GITHUB_TOKEN rate limit per repository'},doc)
 assert.equal(general.status,'SUPPORTED')
 assert.equal(general.rate,null)
 assert.equal(general.rateLimits.standard,900)
 assert.equal(general.rateLimits.enterprise,11000)
 assert.match(general.reason,/900.*11,000/)
 assert.ok(general.packet.evidence.some(n=>n.id===general.rateLimits.evidenceId&&n.text.includes('11,000')))
 assert.equal(evaluate({query:'What is my GITHUB_TOKEN rate limit?'},doc).status,'NEEDS_CONTEXT')
 assert.equal(evaluate({query,budget:32},doc).rateLimits,undefined)
 assert.equal(evaluate({query},{...doc,url:'https://example.org/'}).rateLimits,undefined)
 assert.equal(evaluate({query,ownership:'enterprise'},doc).rate,11000)
 assert.equal(evaluate({query,ownership:'standard'},doc).rate,900)
 assert.equal(evaluate({query,ownership:'standard'},{...doc,html:'<p>GITHUB_TOKEN rate limit changed.</p>'}).status,'REVIEW')
})

test('non-GitHub URL or unrelated query stays in REVIEW',()=>{
 const doc={url:'https://docs.gitlab.com/example',html:'<p>The rate limit for GITHUB_TOKEN is 900 requests per hour per repository. For requests to resources that belong to a GitHub Enterprise Cloud account, the limit is 11,000 requests per hour per repository.</p>'}
 const nonGithub=evaluate({query:'GITHUB_TOKEN rate limit',ownership:'enterprise'},doc)
 assert.equal(nonGithub.status,'REVIEW')
 assert.equal(nonGithub.rate,null)

 const unrelated=evaluate({query:'repository permissions',ownership:'enterprise'},{url:'https://docs.github.com/example',html:doc.html})
 assert.equal(unrelated.status,'REVIEW')
 assert.equal(unrelated.rate,null)
})

test('Cloudflare CPU time limit resolves Workers Free vs Paid from table',()=>{
 const cfDoc={
  url:'https://developers.cloudflare.com/workers/platform/limits/',
  html:'<main><h1>Limits</h1><h2>CPU time</h2><table><tr><th>Limit</th><th>Workers Free</th><th>Workers Paid</th></tr><tr><td>CPU time per HTTP request</td><td>10 ms</td><td>5 min (default: 30 seconds)</td></tr></table></main>'
 }
 const both=evaluate({query:'CPU time per HTTP request'},cfDoc)
 assert.equal(both.status,'SUPPORTED')
 assert.match(both.reason,/10 ms.*30 seconds/)
 assert.ok(['10 ms','30 seconds'].every(value=>both.packet.evidence.some(n=>n.text.includes(value))))
 assert.equal(evaluate({query:'What is my CPU time per HTTP request?'},cfDoc).status,'NEEDS_CONTEXT')
 const free=evaluate({query:'CPU time per HTTP request',planTier:'free'},cfDoc)
 assert.equal(free.status,'SUPPORTED')
 assert.match(free.reason,/10 ms/)
 const paid=evaluate({query:'CPU time per HTTP request',planTier:'paid'},cfDoc)
 assert.equal(paid.status,'SUPPORTED')
 assert.match(paid.reason,/30 seconds/)
})

test('Vite 7 Node.js compatibility resolves version pins',()=>{
 const viteDoc={
  url:'https://vite.dev/blog/announcing-vite7',
  html:'<main><h1>Vite 7.0 is out!</h1><p>Vite now requires Node.js 20.19+, 22.12+. We have dropped Node.js 18.</p></main>'
 }
 assert.equal(evaluate({query:'Vite 7 Node.js version'},viteDoc).status,'NEEDS_CONTEXT')
 assert.equal(evaluate({query:'Vite 7 Node.js version',runtimeVersion:'20.18.0'},viteDoc).status,'UNSUPPORTED')
 assert.equal(evaluate({query:'Vite 7 Node.js version',runtimeVersion:'22.11.0'},viteDoc).status,'UNSUPPORTED')
 assert.equal(evaluate({query:'Vite 7 Node.js version',runtimeVersion:'22.15.1'},viteDoc).status,'SUPPORTED')
})

test('changed source minimums override earlier Vite requirements',()=>{
 const doc={url:'https://vite.dev/blog/announcing-vite7',html:'<p>Vite now requires Node.js 20.20+, 22.14+.</p>'}
 const check=runtimeVersion=>evaluate({query:'Vite 7 Node.js',runtimeVersion},doc).status
 assert.equal(check('22.13.0'),'UNSUPPORTED')
 assert.equal(check('v22.14.1'),'SUPPORTED')
 assert.equal(check('20.19'),'UNSUPPORTED')
 assert.equal(check('22.15invalid'),'NEEDS_CONTEXT')
 assert.equal(check('23'),'NEEDS_CONTEXT')
})

test('Workers limits are bound to the HTTP row and the column, not the value format',()=>{
 const url='https://developers.cloudflare.com/workers/platform/limits/'
 const html='<table><tr><th>Limit</th><th>Workers Paid</th><th>Workers Free</th></tr><tr><td>CPU time per HTTP request</td><td>60 seconds</td><td>12 ms</td></tr></table>'
 const q={query:'CPU time per HTTP request',planTier:'paid'}
 assert.match(evaluate(q,{url,html}).reason,/60 seconds/)
 assert.equal(evaluate(q,{url,html:html.replace('HTTP request','Cron Trigger')}).status,'REVIEW')
 assert.equal(evaluate(q,{url,html:html.replace('Workers Paid','Unknown')}).status,'REVIEW')
})
