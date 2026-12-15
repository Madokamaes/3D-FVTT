// Store only a known preset on a Token. Blink and lip motion stay
// separate from the presets so animation can continue while a face is selected.
export const EXPRESSIONS = Object.freeze({
  neutral: ['默认','face-meh',{}],
  resolve: ['认真','crosshairs',{Expr_Resolve:1, BrowKnit:.48, Squint:.16, Press:.18}],
  calm: ['平静','leaf',{Expr_Calm:1}],
  joy: ['喜悦','face-laugh-beam',{Expr_Joy:1}],
  approval: ['赞许','face-smile',{Expr_Approval:1}],
  relief: ['释然','wind',{Expr_Relief:1}],
  thought: ['思考','lightbulb',{Expr_Thought:1}],
  question: ['疑惑','circle-question',{Expr_Question:1}],
  surprise: ['惊讶','face-surprise',{Expr_Surprise:1}],
  concern: ['担忧','face-frown',{Expr_Concern:1}],
  pout: ['鼓脸','face-angry',{Pout:.92,BrowKnit:.25}],
  smile: ['浅笑','face-grin',{HalfSmile:.85,BrowSoft:.3}]
});
export const expressionId = id => typeof id === 'string' && Object.hasOwn(EXPRESSIONS,id) ? id : 'neutral';
