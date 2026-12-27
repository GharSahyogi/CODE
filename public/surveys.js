// The household surveys people can answer. id is saved with each home's answers, so never change or reuse one.
// before: asked on the opening page. The second survey asks only for a locality there, which is saved as the place.
import { city, questions } from './survey-questions.js';
import { secondQuestions } from './survey-second.js';

export const surveys = [
  { id:1, name:'First survey', path:'/survey', code:'survey-qr', before:[city], questions },
  { id:2, name:'Second survey', path:'/survey-2', code:'survey-2-qr', before:[], questions:secondQuestions }
];
export const surveyById = id => surveys.find(survey => survey.id === Number(id));
export const allQuestions = survey => [...survey.before, ...survey.questions];
