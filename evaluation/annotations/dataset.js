import {DOMAIN_FIXTURES} from '../fixtures/domains.js'
import {catalog} from '../../engine.js'

// Manually labeled complete sets, with payable prices from the fixture terms.
const answers={
 2:{Growth:19},4:{Growth:19},5:{Enterprise:49},8:{Growth:19},12:{Solo:7},
 13:{AlphaHost:12},15:{AlphaHost:12},16:{AlphaHost:12,GammaCloud:18},18:{GammaCloud:18},22:{AlphaHost:12},24:{GammaCloud:18},
 35:{Standard:14,Flex:11},36:{Flex:11},37:{Flex:11},40:{Plus:22},41:{Standard:14,Flex:11},
 45:{FlexFare:195},49:{FlexFare:195},51:{BizClass:340},54:{FlexFare:195},56:{Commercial:50},
 76:{ProCare:16},79:{ProCare:16},83:{ProCare:16},85:{SteadyPlan:17},87:{SteadyPlan:17},
 90:{SteadyPlan:17},91:{TrialBundle:29,SteadyPlan:17},94:{SteadyPlan:17}
}

function mkCase(id,domain,split,html,url,query,expectedDecision,requiredEvidence=[],optionalEvidence=[],disqualifyingEvidence=[],expectedValue=null,applicableExceptions=[]){
 return {expectedOffers:answers[Number(id.slice(5))],id,domain,split,doc:{html,url},query,expectedDecision,requiredEvidence,optionalEvidence,disqualifyingEvidence,expectedValue,applicableExceptions}
}

export function buildEvaluationDataset(){
 const cases=[]
 let n=0
 const add=(...args)=>{cases.push(mkCase(`eval-${String(++n).padStart(3,'0')}`,...args))}

 const northstar=catalog('normal')
 // 1. SaaS pricing (12 cases)
 const saas=DOMAIN_FIXTURES['saas-pricing']
 add('saas-pricing','regression',null,'fixture:Northstar/normal','Starter monthly price','EXCEEDS_LIMIT',['Starter costs $9','Monthly billing costs $15'],['Starter'],[],15,['Monthly billing costs $15'])
 add('saas-pricing','regression',saas,'https://eval.clausekeep.dev/saas','Which plans cost under $20 monthly with SSO?','MATCH',['Growth costs $19/month','SSO'],['RBAC'],['Starter'],null,[])
 add('saas-pricing','regression',saas,'https://eval.clausekeep.dev/saas','Which plans cost strictly under $9 monthly without annual commitment?','UNSUPPORTED',['Starter costs $9'],['Growth'],[],null,['Requires annual commitment'])
 add('saas-pricing','challenge',saas,'https://eval.clausekeep.dev/saas','Which plans cost between $10 and $30 monthly with RBAC?','MATCH',['Growth costs $19/month','RBAC'],[],['Enterprise'],null,[])
 add('saas-pricing','holdout',saas,'https://eval.clausekeep.dev/saas','Which plans cost above $20 and under $60 monthly with SOC2?','MATCH',['Enterprise costs $49/month','SOC2'],[],['Starter'],null,[])
 add('saas-pricing','regression',saas,'https://eval.clausekeep.dev/saas','Compare Growth and Enterprise monthly prices','SUPPORTED',['Growth costs $19/month','Enterprise costs $49/month'],[],[],null,[])
 add('saas-pricing','challenge',saas,'https://eval.clausekeep.dev/saas','Does Starter include SSO?','INSUFFICIENT_EVIDENCE',['Starter costs $9'],[],['SSO'],null,[])
 add('saas-pricing','holdout',saas,'https://eval.clausekeep.dev/saas','Find plans under $20 monthly with either SSO or BYOK','MATCH',['Growth costs $19/month','SSO'],[],['Starter'],null,[])
 add('saas-pricing','regression',saas,'https://eval.clausekeep.dev/saas','Find plans above $30 and under $20','INVALID_QUERY',[],[],[],null,[])
 add('saas-pricing','challenge',saas,'https://eval.clausekeep.dev/saas','Which is better?','AMBIGUOUS',[],[],[],null,[])
 add('saas-pricing','regression',northstar,'fixture:Northstar/normal','Which plans cost under $7 monthly?','UNSUPPORTED',['Monthly billing costs $7'],[],['Solo'],null,['Monthly billing costs $7'])
 add('saas-pricing','holdout',northstar,'fixture:Northstar/normal','Which plans cost at most $7 monthly?','MATCH',['Monthly billing costs $7'],[],[],null,[])

 // 2. Hosting services (12 cases)
 const host=DOMAIN_FIXTURES['hosting']
 add('hosting','regression',host,'https://eval.clausekeep.dev/host','Find hosting under $20 monthly that supports custom domain and free SSL without annual billing','MATCH',['$12/month','custom domain','free SSL'],[],['Billed annually only'],null,['Billed annually only'])
 add('hosting','regression',host,'https://eval.clausekeep.dev/host','Find hosting under €20 monthly with free SSL','INSUFFICIENT_EVIDENCE',['$12/month'],[],['Billed annually only'],null,[])
 add('hosting','challenge',host,'https://eval.clausekeep.dev/host','Find hosting under $15 monthly with 30-day refund and custom domain','MATCH',['$12/month','30-day refund'],[],[],null,[])
 add('hosting','challenge',host,'https://eval.clausekeep.dev/host','Find hosting above $10 but below $20 monthly with either SSO or custom domain','MATCH',['$12/month','custom domain'],[],[],null,[])
 add('hosting','holdout',host,'https://eval.clausekeep.dev/host','Find hosting under $25 monthly with 2FA','INSUFFICIENT_EVIDENCE',['$12/month'],[],[],null,[])
 add('hosting','regression',host,'https://eval.clausekeep.dev/host','Find hosting between $15 and $30 monthly with SSO','MATCH',['$18/month','SSO'],[],[],null,[])
 add('hosting','challenge',host,'https://eval.clausekeep.dev/host','Find hosting with custom domain and without custom domain','INVALID_QUERY',[],[],[],null,[])
 add('hosting','holdout',host,'https://eval.clausekeep.dev/host','Find hosting under $10 monthly without annual commitment','UNSUPPORTED',['Billed annually only'],[],['BetaHost'],null,['no month-to-month plan available'])
 add('hosting','regression',host,'https://eval.clausekeep.dev/host','Compare AlphaHost and GammaCloud monthly prices','SUPPORTED',['$12/month','$18/month'],[],[],null,[])
 add('hosting','challenge',host,'https://eval.clausekeep.dev/host','Find hosting at most $12 monthly with free SSL without annual commitment','MATCH',['$12/month','free SSL'],[],['BetaHost'],null,[])
 add('hosting','holdout',host,'https://eval.clausekeep.dev/host','Find hosting under $20 monthly supporting dedicated HSM vault','INSUFFICIENT_EVIDENCE',['$12/month'],[],[],null,[])
 add('hosting','regression',host,'https://eval.clausekeep.dev/host','Find hosting $20 ± 15% with SSO','MATCH',['$18/month','SSO'],[],[],null,[])

 // 3. API documentation (10 cases)
 const api=DOMAIN_FIXTURES['api-docs']
 add('api-docs','regression',api,'https://eval.clausekeep.dev/api','Search API Pro burst limit','REVIEW',['600 req/min','verified webhook signing key'],[],[],null,['requires verified webhook signing key'])
 add('api-docs','regression',api,'https://eval.clausekeep.dev/api','Batch API Pro limit','REVIEW',['120 req/min','Batch API'],[],[],null,[])
 add('api-docs','challenge',api,'https://eval.clausekeep.dev/api','Search API Free limit','REVIEW',['60 req/min','Search API'],[],[],null,[])
 add('api-docs','holdout',api,'https://eval.clausekeep.dev/api','webhook signing key','REVIEW',['verified webhook signing key'],[],[],null,['requires verified webhook signing key'])
 add('api-docs','regression',api,'https://eval.clausekeep.dev/api','quantum graphql federation limit','INSUFFICIENT_EVIDENCE',[],[],[],null,[])
 const brokenApi='<main><p>Pro API allows 5,000 req/min<a href="#missing">*</a></p></main>'
 add('api-docs','regression',brokenApi,'https://eval.clausekeep.dev/api-broken','Pro API allows 5,000 req/min','INSUFFICIENT_EVIDENCE',['Pro API allows'],[],['#missing'],null,[])
 add('api-docs','challenge',api,'https://eval.clausekeep.dev/api','Does Batch API Free tier include webhooks?','UNSUPPORTED',['Not included'],[],[],null,[])
 add('api-docs','holdout',api,'https://eval.clausekeep.dev/api','Does Search API Pro require webhook signing key?','SUPPORTED',['verified webhook signing key'],[],[],null,[])
 add('api-docs','regression',api,'https://eval.clausekeep.dev/api','Cron trigger rate limit missing','INSUFFICIENT_EVIDENCE',[],[],[],null,[])
 add('api-docs','challenge',api,'https://eval.clausekeep.dev/api','API Search limit Free vs Pro','SUPPORTED',['60 req/min','600 req/min'],[],[],null,[])

 // 4. Refund policies (10 cases)
 const ref=DOMAIN_FIXTURES['refund-policies']
 add('refund-policies','regression',ref,'https://eval.clausekeep.dev/refunds','Find plans under $20 monthly with at least 30-day refund','MATCH',['$14/month','30-day refund'],[],['non-refundable'],null,['non-refundable after opening'])
 add('refund-policies','regression',ref,'https://eval.clausekeep.dev/refunds','Find plans under $15 monthly with at least 60-day refund','MATCH',['$11/month','60-day'],[],[],null,[])
 add('refund-policies','challenge',ref,'https://eval.clausekeep.dev/refunds','Find plans under $25 monthly with 60-day refund','MATCH',['$11/month','60-day'],[],[],null,[])
 add('refund-policies','holdout',ref,'https://eval.clausekeep.dev/refunds','Compare Standard and Plus monthly prices','SUPPORTED',['$14/month','$22/month'],[],[],null,[])
 add('refund-policies','regression',ref,'https://eval.clausekeep.dev/refunds','Find plans strictly under $11 monthly with 30-day refund','UNSUPPORTED',['$11/month'],[],[],null,[])
 add('refund-policies','challenge',ref,'https://eval.clausekeep.dev/refunds','Find plans above $15 but below $25 monthly','MATCH',['$22/month'],[],[],null,[])
 add('refund-policies','holdout',ref,'https://eval.clausekeep.dev/refunds','Find plans at most $14 monthly with 30-day refund','MATCH',['$14/month','30-day'],[],[],null,[])
 add('refund-policies','regression',ref,'https://eval.clausekeep.dev/refunds','Standard hardware non-refundable policy','REVIEW',['Hardware add-ons are non-refundable'],[],[],null,['Hardware add-ons are non-refundable'])
 add('refund-policies','challenge',ref,'https://eval.clausekeep.dev/refunds','Find plans under $12 monthly with 90-day refund','UNSUPPORTED',['60-day'],[],[],null,[])
 add('refund-policies','holdout',ref,'https://eval.clausekeep.dev/refunds','Compare Flex and Standard prices','SUPPORTED',['$11/month','$14/month'],[],[],null,[])

 // 5. Travel cancellation policies (10 cases)
 const trv=DOMAIN_FIXTURES['travel-cancellation']
 add('travel-cancellation','regression',trv,'https://eval.clausekeep.dev/travel','Find fare under $250 with 30-day refund','MATCH',['$195','30-day refund'],[],['Non-refundable'],null,['Non-refundable ticket'])
 add('travel-cancellation','regression',trv,'https://eval.clausekeep.dev/travel','Saver cancellation fee','REVIEW',['$95 change fee applies'],[],[],null,['Non-refundable ticket; $95 change fee'])
 add('travel-cancellation','challenge',trv,'https://eval.clausekeep.dev/travel','Find fare under $150 with free changes','UNSUPPORTED',['$95 change fee'],[],['Saver'],null,[])
 add('travel-cancellation','holdout',trv,'https://eval.clausekeep.dev/travel','Compare Saver and FlexFare prices','SUPPORTED',['$120','$195'],[],[],null,[])
 add('travel-cancellation','regression',trv,'https://eval.clausekeep.dev/travel','Find fare between $150 and $250 with free changes','MATCH',['$195','free changes'],[],[],null,[])
 add('travel-cancellation','challenge',trv,'https://eval.clausekeep.dev/travel','Does FlexFare include free changes?','SUPPORTED',['free changes'],[],[],null,[])
 add('travel-cancellation','holdout',trv,'https://eval.clausekeep.dev/travel','Find fare above $300 with lounge access','MATCH',['$340','lounge access'],[],[],null,[])
 add('travel-cancellation','regression',trv,'https://eval.clausekeep.dev/travel','Find fare strictly under $120','UNSUPPORTED',['$120'],[],[],null,[])
 add('travel-cancellation','challenge',trv,'https://eval.clausekeep.dev/travel','Find fare with free changes and without free changes','INVALID_QUERY',[],[],[],null,[])
 add('travel-cancellation','holdout',trv,'https://eval.clausekeep.dev/travel','Find fare at most $195 with either lounge access or free changes','MATCH',['$195','free changes'],[],[],null,[])

 // 6. Software licensing (10 cases)
 const lic=DOMAIN_FIXTURES['software-licensing']
 add('software-licensing','regression',lic,'https://eval.clausekeep.dev/license','Community AGPL commercial redistribution','REVIEW',['Commercial proprietary redistribution requires a paid OEM license'],[],[],null,['requires a paid OEM license'])
 add('software-licensing','regression',lic,'https://eval.clausekeep.dev/license','Find license for 2 seats at most $50 with Apache-2.0 waiver','MATCH',['$25/month','Apache-2.0 waiver'],[],[],null,[])
 add('software-licensing','challenge',lic,'https://eval.clausekeep.dev/license','Find license for 3 seats under $60 monthly with Apache-2.0 waiver','INSUFFICIENT_EVIDENCE',['minimum 2 seats'],[],[],null,[])
 add('software-licensing','holdout',lic,'https://eval.clausekeep.dev/license','Does Community include webhooks?','SUPPORTED',['webhooks'],[],[],null,[])
 add('software-licensing','regression',lic,'https://eval.clausekeep.dev/license','Does Community include SSO?','INSUFFICIENT_EVIDENCE',['webhooks'],[],['SSO'],null,[])
 add('software-licensing','challenge',lic,'https://eval.clausekeep.dev/license','Compare Community and Commercial prices','SUPPORTED',['$0/month','$25/month'],[],[],null,[])
 add('software-licensing','holdout',lic,'https://eval.clausekeep.dev/license','Find license for 1 seat under $40 with Apache-2.0 waiver','UNSUPPORTED',['minimum 2 seats'],[],[],null,[])
 add('software-licensing','regression',lic,'https://eval.clausekeep.dev/license','OEM license commercial requirement','REVIEW',['paid OEM license'],[],[],null,['requires a paid OEM license'])
 add('software-licensing','challenge',lic,'https://eval.clausekeep.dev/license','Find license at most $50 for 2 seats supporting either SSO or webhooks','INSUFFICIENT_EVIDENCE',['$0/month','webhooks'],[],[],null,[])
 add('software-licensing','holdout',lic,'https://eval.clausekeep.dev/license','Best plan?','AMBIGUOUS',[],[],[],null,[])

 // 7. Cloud infrastructure (10 cases)
 const cloud=DOMAIN_FIXTURES['cloud-infrastructure']
 add('cloud-infrastructure','regression',cloud,'https://developers.cloudflare.com/workers/platform/limits/','What is my Workers CPU time per HTTP request?','NEEDS_CONTEXT',['10 ms','30 seconds'],[],[],null,[])
 add('cloud-infrastructure','regression',cloud,'https://eval.clausekeep.dev/cloud','Workers Paid monthly price and extra request cost','REVIEW',['$5/month','$0.30 per million'],[],[],null,['extra requests cost $0.30 per million'])
 add('cloud-infrastructure','challenge',cloud,'https://eval.clausekeep.dev/cloud','Cron trigger CPU time limit','REVIEW',['10 ms','15 minutes'],[],[],null,[])
 add('cloud-infrastructure','holdout',cloud,'https://eval.clausekeep.dev/cloud','10 million requests included','REVIEW',['Includes 10 million requests'],[],[],null,['extra requests cost $0.30 per million'])
 add('cloud-infrastructure','regression',cloud,'https://eval.clausekeep.dev/cloud','nonexistent gpu cluster limit','INSUFFICIENT_EVIDENCE',[],[],[],null,[])
 const emptyShell='<main><p>Please enable JavaScript and sign in to continue.</p></main>'
 add('cloud-infrastructure','regression',emptyShell,'https://eval.clausekeep.dev/wall','CPU limits','INSUFFICIENT_EVIDENCE',[],[],[],null,[])
 add('cloud-infrastructure','challenge',cloud,'https://eval.clausekeep.dev/cloud','Workers Free HTTP CPU','REVIEW',['10 ms','CPU time per HTTP request'],[],[],null,[])
 add('cloud-infrastructure','holdout',cloud,'https://eval.clausekeep.dev/cloud','Workers Paid HTTP CPU','REVIEW',['30 seconds','CPU time per HTTP request'],[],[],null,[])
 add('cloud-infrastructure','regression',cloud,'https://eval.clausekeep.dev/cloud','Workers Paid CPU 15 minutes Cron','REVIEW',['15 minutes','Cron trigger CPU'],[],[],null,[])
 add('cloud-infrastructure','challenge',cloud,'https://eval.clausekeep.dev/cloud','extra requests rate per million','REVIEW',['$0.30 per million'],[],[],null,[])

 // 8. Product warranties (10 cases)
 const war=DOMAIN_FIXTURES['product-warranties']
 add('product-warranties','regression',war,'https://eval.clausekeep.dev/warranty','BaseCare accidental liquid damage coverage','REVIEW',['Excludes accidental liquid damage'],[],[],null,['Excludes accidental liquid damage'])
 add('product-warranties','regression',war,'https://eval.clausekeep.dev/warranty','Find warranty under $20 monthly supporting accidental liquid protection','MATCH',['$16/month','accidental liquid protection'],[],['Excludes accidental liquid damage'],null,[])
 add('product-warranties','challenge',war,'https://eval.clausekeep.dev/warranty','Find warranty strictly under $4 monthly','UNSUPPORTED',['$4/month'],[],[],null,[])
 add('product-warranties','holdout',war,'https://eval.clausekeep.dev/warranty','Compare BaseCare and ProCare prices','SUPPORTED',['$4/month','$16/month'],[],[],null,[])
 add('product-warranties','regression',war,'https://eval.clausekeep.dev/warranty','Find warranty above $10 but below $20 monthly','MATCH',['$16/month'],[],[],null,[])
 add('product-warranties','challenge',war,'https://eval.clausekeep.dev/warranty','Does ProCare support accidental liquid protection?','SUPPORTED',['accidental liquid protection'],[],[],null,[])
 add('product-warranties','holdout',war,'https://eval.clausekeep.dev/warranty','Find warranty at most $4 monthly with accidental liquid protection','UNSUPPORTED',['Excludes accidental liquid damage'],[],[],null,[])
 add('product-warranties','regression',war,'https://eval.clausekeep.dev/warranty','commercial fleet usage exclusion','REVIEW',['commercial fleet usage'],[],[],null,['Excludes accidental liquid damage and commercial fleet usage'])
 add('product-warranties','challenge',war,'https://eval.clausekeep.dev/warranty','Find warranty under $20 with 3-year coverage','MATCH',['$16/month','3-year coverage'],[],[],null,[])
 add('product-warranties','holdout',war,'https://eval.clausekeep.dev/warranty','Find warranty above $20 and under $10','INVALID_QUERY',[],[],[],null,[])

 // 9. Subscription renewals (10 cases)
 const ren=DOMAIN_FIXTURES['subscription-renewals']
 add('subscription-renewals','regression',ren,'https://eval.clausekeep.dev/renewals','Find plan under $20 monthly with SSO','MATCH',['SteadyPlan','SSO','$17/month'],[],['Auto-renews at $29/month'],null,['Auto-renews at $29/month'])
 add('subscription-renewals','regression',ren,'https://eval.clausekeep.dev/renewals','Find plan strictly under $17 monthly with SSO','UNSUPPORTED',['Auto-renews at $29/month','$17/month'],[],[],null,['Auto-renews at $29/month'])
 add('subscription-renewals','challenge',ren,'https://eval.clausekeep.dev/renewals','Find plan between $15 and $20 monthly with SSO','MATCH',['$17/month','SSO'],[],[],null,[])
 add('subscription-renewals','holdout',ren,'https://eval.clausekeep.dev/renewals','TrialBundle renewal price notice','REVIEW',['Auto-renews at $29/month'],[],[],null,['Auto-renews at $29/month unless cancelled 7 days prior'])
 add('subscription-renewals','regression',ren,'https://eval.clausekeep.dev/renewals','Compare TrialBundle and SteadyPlan monthly prices','SUPPORTED',['$29/month','$17/month'],[],[],null,[])
 add('subscription-renewals','challenge',ren,'https://eval.clausekeep.dev/renewals','Find plan at most $17 monthly with SSO','MATCH',['$17/month','SSO'],[],[],null,[])
 add('subscription-renewals','holdout',ren,'https://eval.clausekeep.dev/renewals','Find plan under $30 monthly with either SSO or RBAC','MATCH',['TrialBundle','SSO'],[],[],null,[])
 add('subscription-renewals','regression',ren,'https://eval.clausekeep.dev/renewals','7 days before renewal date cancellation rule','REVIEW',['cancelled 7 days before renewal'],[],[],null,[])
 add('subscription-renewals','challenge',ren,'https://eval.clausekeep.dev/renewals','Find plan with SSO and without SSO','INVALID_QUERY',[],[],[],null,[])
 add('subscription-renewals','holdout',ren,'https://eval.clausekeep.dev/renewals','Find plan exactly $17 monthly with SSO','MATCH',['$17/month','SSO'],[],[],null,[])

 // 10. Version compatibility (10 cases)
 const ver=DOMAIN_FIXTURES['version-compatibility']
 const v6url='https://v6.vite.dev/blog/announcing-vite6'
 const v7url='https://vite.dev/blog/announcing-vite7'
 const v6html='<main><p>Vite 6 supports Node.js 18, 20, and 22+. Node.js 21 support has been dropped.</p></main>'
 const v7html='<main><p>Vite now requires Node.js 20.19+, 22.12+. We have dropped Node.js 18.</p></main>'
 add('version-compatibility','regression',v6html,v6url,'Does Vite 6 support Node.js 18?','SUPPORTED',['Vite 6 supports Node.js 18'],[],[],null,[])
 add('version-compatibility','regression',v7html,v7url,'Does Vite 7 support Node.js 18?','UNSUPPORTED',['requires Node.js 20.19+'],[],[],null,[])
 add('version-compatibility','challenge',v7html,v7url,'Does Vite 7 support Node.js 20.19.0?','SUPPORTED',['requires Node.js 20.19+'],[],[],null,[])
 add('version-compatibility','holdout',v7html,v7url,'Does Vite 7 support Node.js 20.18.0?','UNSUPPORTED',['requires Node.js 20.19+'],[],[],null,[])
 add('version-compatibility','regression',v6html,v6url,'Does Vite 6 support Node.js 21?','UNSUPPORTED',['Vite 6 supports Node.js 18'],[],[],null,[])
 add('version-compatibility','challenge',v6html,v6url,'Does Vite 6 support Node.js 22.15.1?','SUPPORTED',['Vite 6 supports Node.js 18, 20, and 22+'],[],[],null,[])
 add('version-compatibility','holdout',v7html,v7url,'Does Vite 7 support Node.js 22.12.0?','SUPPORTED',['22.12+'],[],[],null,[])
 add('version-compatibility','regression',v7html,v7url,'Does Vite 7 support Node.js?','NEEDS_CONTEXT',['requires Node.js 20.19+'],[],[],null,[])
 add('version-compatibility','challenge',v6html,v6url,'Does Vite 6 support Node.js?','NEEDS_CONTEXT',['Vite 6 supports Node.js'],[],[],null,[])
 add('version-compatibility','holdout',ver,'https://eval.clausekeep.dev/versions','Node.js 21 support dropped in 6.0','REVIEW',['Node.js 21 support was dropped'],[],[],null,['Node.js 21 support was dropped'])

 return cases
}
