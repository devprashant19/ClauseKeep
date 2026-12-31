import {buildEvaluationDataset} from '../annotations/dataset.js'
export const holdoutCases=()=>buildEvaluationDataset().filter(c=>c.split==='holdout')
