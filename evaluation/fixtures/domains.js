export const DOMAIN_FIXTURES={
 'saas-pricing':`<main><h1>SaaS Matrix</h1>
  <section><h2>Starter</h2><p>Starter costs $9/month<a href="#s1">*</a>. Includes webhooks and email support.</p><aside id="s1">* Requires annual commitment ($108 upfront). Monthly billing costs $15.</aside></section>
  <section><h2>Growth</h2><p>Growth costs $19/month with monthly billing, SSO, RBAC, and audit log.</p></section>
  <section><h2>Enterprise</h2><p>Enterprise costs $49/month with monthly billing, SSO, RBAC, SOC2, and custom domain.</p></section>
 </main>`,
 'hosting':`<main><h1>Cloud Hosting Providers</h1>
  <section><h2>AlphaHost</h2><p>Costs $12/month with monthly billing, free SSL, custom domain, and 30-day refund.</p></section>
  <section><h2>BetaHost</h2><p>Starts at $8/month (<a href="#bh">*</a>). Free SSL and custom domain.</p><aside id="bh">* Billed annually only; no month-to-month plan available.</aside></section>
  <section><h2>GammaCloud</h2><p>Costs $18/month with monthly billing, free SSL, and SSO.</p></section>
  <section><h2>DeltaBox</h2><p>Costs $28/month with monthly billing, free SSL, custom domain, and 2FA.</p></section>
 </main>`,
 'api-docs':`<main><h1>Gateway API Quotas</h1>
  <table>
   <tr><th scope="col">Endpoint</th><th scope="col">Free</th><th scope="col">Pro</th></tr>
   <tr><th>Search API</th><td>60 req/min</td><td>600 req/min<a href="#api1">*</a></td></tr>
   <tr><th>Batch API</th><td>Not included</td><td>120 req/min</td></tr>
  </table>
  <aside id="api1">* Burst limit 600 req/min requires verified webhook signing key.</aside>
 </main>`,
 'refund-policies':`<main><h1>Refund Schedule</h1>
  <section><h2>Standard</h2><p>Costs $14/month with monthly billing and 30-day refund<a href="#rf1">*</a>.</p><aside id="rf1">* Hardware add-ons are non-refundable after opening.</aside></section>
  <section><h2>Plus</h2><p>Costs $22/month with monthly billing and 14-day refund.</p></section>
  <section><h2>Flex</h2><p>Costs $11/month with monthly billing and 60-day money-back guarantee.</p></section>
 </main>`,
 'travel-cancellation':`<main><h1>Fare Classes</h1>
  <section><h2>Saver</h2><p>Costs $120<a href="#tc1">*</a>. Carry-on bag included.</p><aside id="tc1">* Non-refundable ticket; $95 change fee applies before departure.</aside></section>
  <section><h2>FlexFare</h2><p>Costs $195 with monthly installment option, 30-day refund, and free changes.</p></section>
  <section><h2>BizClass</h2><p>Costs $340 with lounge access and 100% refundable cancellation up to 24 hours prior.</p></section>
 </main>`,
 'software-licensing':`<main><h1>License Tiers</h1>
  <section><h2>Community</h2><p>Free ($0/month) under AGPL-3.0<a href="#sl1">*</a>. Includes webhooks.</p><aside id="sl1">* Commercial proprietary redistribution requires a paid OEM license.</aside></section>
  <section><h2>Commercial</h2><p>Costs $25/month per seat (minimum 2 seats) with monthly billing and Apache-2.0 waiver.</p></section>
 </main>`,
 'cloud-infrastructure':`<main><h1>Compute Workers</h1>
  <table>
   <tr><th scope="col">Metric</th><th scope="col">Workers Free</th><th scope="col">Workers Paid</th></tr>
   <tr><td>CPU time per HTTP request</td><td>10 ms</td><td>30 seconds</td></tr>
   <tr><td>Cron trigger CPU</td><td>10 ms</td><td>15 minutes</td></tr>
  </table>
  <p>Workers Paid costs $5/month<a href="#ci1">*</a> with monthly billing.</p>
  <aside id="ci1">* Includes 10 million requests; extra requests cost $0.30 per million.</aside>
 </main>`,
 'product-warranties':`<main><h1>Hardware Warranties</h1>
  <section><h2>BaseCare</h2><p>Costs $4/month with 1-year limited warranty<a href="#pw1">*</a>.</p><aside id="pw1">* Excludes accidental liquid damage and commercial fleet usage.</aside></section>
  <section><h2>ProCare</h2><p>Costs $16/month with monthly billing, 3-year coverage, and accidental liquid protection.</p></section>
 </main>`,
 'subscription-renewals':`<main><h1>Renewal Terms</h1>
  <section><h2>TrialBundle</h2><p>Introductory $7/month for first 3 months<a href="#sr1">*</a>. Includes SSO.</p><aside id="sr1">* Auto-renews at $29/month unless cancelled 7 days before renewal date.</aside></section>
  <section><h2>SteadyPlan</h2><p>Costs $17/month with monthly billing, flat renewal $17/month, and SSO.</p></section>
 </main>`,
 'version-compatibility':`<main><h1>Runtime Matrix</h1>
  <section><h2>Framework v6</h2><p>Vite 6 supports Node.js 18, 20, and 22+.<a href="#vc1">*</a></p><aside id="vc1">* Node.js 21 support was dropped in 6.0.</aside></section>
  <section><h2>Framework v7</h2><p>Vite 7 requires Node.js 20.19+, 22.12+. Node.js 18 has been dropped.</p></section>
 </main>`
}
