#!/bin/zsh
set -eu
cd "${0:A:h:h}"
exec node --env-file=.env --input-type=module -e '
import {createServer} from "./server.mjs";
import {runtime} from "./reasoning.mjs";
const config=runtime(process.env);
if (!config.converse) {console.error("Check your .env provider, key, model and request limit.");process.exit(1)}
const port=Number(process.env.RIPPLE_PORT || 4174);
const server=createServer(config);
server.listen(port,"127.0.0.1",async ()=>{
  console.log("RIPPLE · http://127.0.0.1:"+port+" · AI configured, "+(Number.isFinite(config.limit) ? config.limit+" requests maximum this run" : "no local request cap"));
  if(process.env.RIPPLE_CHECK !== "yes") return;
  try {
    const reply=await config.converse({prompt:"Take me forward by nine days.",scenario:"oil",day:1,duration:30,country:"Spain",branch:"original",reopen:null,pending:null});
    console.log(reply.command.toLowerCase()==="go to day 10"?"AI verified · Day 10":"AI responded · unexpected interpretation");
  } catch(e) {
    const safe=/^(Provider HTTP [0-9]{3} \([a-z /]+\)|Reply exceeded token limit|Invalid JSON reply|Missing reply|Invalid reply|fetch failed)$/;
    console.log("AI check failed · "+(safe.test(e.message)?e.message:e.name==="TimeoutError"?"timeout":"unrecognized response"));
  }
});
'
