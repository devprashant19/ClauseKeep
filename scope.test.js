import {evaluate} from './engine.js'
import test from 'node:test'
import assert from 'node:assert/strict'
test('rates extracted from scoped evidence, never assumed',()=>{
 const doc={url:'https://docs.github.com/example',html:'<p>The rate limit for GITHUB_TOKEN is 900 requests per hour per repository. For requests to resources that belong to a GitHub Enterprise Cloud account, the limit is 11,000 requests per hour per repository.</p>'}
 const query='GITHUB_TOKEN rate limit'
 assert.equal(evaluate({query},doc).status,'NEEDS_CONTEXT')
 assert.equal(evaluate({query,ownership:'enterprise'},doc).rate,11000)
 assert.equal(evaluate({query,ownership:'standard'},doc).rate,900)
 assert.equal(evaluate({query,ownership:'standard'},{...doc,html:'<p>GITHUB_TOKEN rate limit changed.</p>'}).status,'REVIEW')
})
