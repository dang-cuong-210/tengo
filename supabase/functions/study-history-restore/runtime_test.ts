import { createStudyHistoryRestoreHandler } from "../../../src/server/studyHistoryRestore.ts";
Deno.test("restore rejects unverified JWT before database access",async()=>{
  let called=false;
  const handler=createStudyHistoryRestoreHandler({authenticate:async()=>{
    called=true;throw {code:"unauthorized"};
  }});
  const response=await handler(new Request("http://localhost",{method:"POST",headers:{Authorization:"Bearer fixture"},body:"{}"}));
  if(response.status!==401||!called)throw Error("Authentication guard failed");
});
