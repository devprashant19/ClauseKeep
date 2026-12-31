import {buildEvaluationDataset} from '../annotations/dataset.js'
export const challengeCases=()=>buildEvaluationDataset().filter(c=>c.split==='challenge')
