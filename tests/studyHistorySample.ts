import type { Language } from "../src/types/domain";
import type { ReviewCard, ReviewLog, PracticeSession, PracticeAnswer } from "../src/types/practice";
import { makeStudyHistoryJson, type HistoryKnowledge } from "../src/lib/validation/studyHistoryExport";
import { ALGORITHM_VERSION } from "../src/lib/fsrs/version";

export function sampleHistory(updatedAt = "2026-12-09T00:00:00Z") {
  const user = "11111111-1111-4111-8111-111111111111", languageId = "22222222-2222-4222-8222-222222222222";
  const date = "2026-12-08T00:00:00Z", due = "2026-12-10T00:00:00Z";
  const owner = {user_id:user,language_id:languageId};
  const language: Language = {
    id:languageId,user_id:user,language_code:"ja",name:"Japanese",native_name:"日本語",
    icon:null,proficiency_level:"N5",sort_order:0,is_archived:false,
  };
  const knowledge: HistoryKnowledge = {
    ...owner,id:"knowledge",kind:"vocabulary",title:"漢字 日本",normalized_title:"漢字 日本",
    updated_at:updatedAt,deleted_at:null,
  };
  const card: ReviewCard = {
    ...owner,id:"card",knowledge_item_id:knowledge.id,direction:"forward",content_revision:date,
    revision:1,stability:2,stability_fast:2,difficulty:5,due_at:due,last_review_at:date,
    repetitions:1,lapses:0,state:2,schedule_status:"review",learning_step:0,scheduled_days:2,
    suspended:false,algorithm_version:ALGORITHM_VERSION,created_at:date,updated_at:date,
  };
  const session: PracticeSession = {
    ...owner,id:"session",mode:"fsrs",started_at:date,ended_at:date,answer_count:1,
    correct_count:1,total_response_ms:500,accuracy:1,
  };
  const answer: PracticeAnswer = {
    ...owner,id:"answer",session_id:session.id,knowledge_item_id:knowledge.id,card_id:card.id,
    request_id:"request",mode:"fsrs",is_correct:true,response_ms:500,answered_at:date,
  };
  const log: ReviewLog = {
    ...owner,id:"log",card_id:card.id,answer_id:answer.id,session_id:session.id,request_id:answer.request_id,
    rating:3,response_ms:500,expected_revision:0,reviewed_at:date,study_date:"2026-12-08",timezone:"Asia/Tokyo",
    was_new:true,desired_retention:.9,algorithm_version:ALGORITHM_VERSION,scheduler_config:{version:"FSRS-7"},
    before_state:{...card,revision:0,state:0,schedule_status:"new",repetitions:0,stability:0,
      stability_fast:0,difficulty:0,due_at:date,last_review_at:null,scheduled_days:0},
    after_state:card,
  };
  const file = makeStudyHistoryJson({knowledge:[knowledge],cards:[card],sessions:[session],answers:[answer],logs:[log]},
    language,"Asia/Tokyo","2026-12-11T12:00:00Z");
  return {file,language,knowledge,card,session,answer,log};
}
