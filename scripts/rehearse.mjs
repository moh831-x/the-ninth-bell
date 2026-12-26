import { RelaySession } from '../src/session.mjs';
import { createInterpreter } from '../src/llm.mjs';

// Fully offline scripted transcript, using the same session engine as the phone.
let line='';
const session=new RelaySession({
  send: message=>{
    if(message.type==='text'){line+=message.token;if(message.last){console.log(`MARA: ${line}\n`);line='';}}
    if(message.type==='end')console.log('LINE: Closed. No phone call was made.');
  },close:()=>{},interpret:createInterpreter({provider:'mock'}),playbackMode:'text-only'
});
try{
  await session.handle({type:'setup',sessionId:'VX'+'0'.repeat(32),callSid:'CA'+'0'.repeat(32)});
  for(const text of ['yes','read logbook','listen at bell','inspect lens','send blue light east','stop']){
    console.log(`YOU: ${text}\n`);await session.handle({type:'prompt',voicePrompt:text,last:true,lang:'en-US'});
  }
}finally{session.dispose();}
