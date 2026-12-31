import {buildEvaluationDataset} from '../annotations/dataset.js'
export const regressionCases=()=>buildEvaluationDataset().filter(c=>c.split==='regression')
