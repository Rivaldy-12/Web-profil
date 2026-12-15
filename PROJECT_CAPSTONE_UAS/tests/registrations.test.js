const test=require("node:test");
const assert=require("node:assert/strict");
const handler=require("../api/registrations");
const configHandler=require("../api/config");

const envKeys=["SUPABASE_URL","SUPABASE_ANON_KEY","SUPABASE_SERVICE_ROLE_KEY","SCHOOL_ADMIN_EMAILS","RATE_LIMIT_SECRET","PPDB_REGISTRATION_OPEN"];
const originalEnv=Object.fromEntries(envKeys.map(key=>[key,process.env[key]]));
const originalFetch=global.fetch;

function configureBackend(){
  process.env.SUPABASE_URL="https://school-test.supabase.co";
  process.env.SUPABASE_ANON_KEY="public-test-key";
  process.env.SUPABASE_SERVICE_ROLE_KEY="server-test-key";
  process.env.SCHOOL_ADMIN_EMAILS="panitia@example.sch.id";
  process.env.RATE_LIMIT_SECRET="test-secret-with-more-than-thirty-two-characters";
  process.env.PPDB_REGISTRATION_OPEN="true";
}

function mockResponse(body,status){
  return{ok:status>=200&&status<300,status:status,json:async()=>body};
}

function responseRecorder(){
  return{
    headers:{},
    statusCode:200,
    setHeader(name,value){this.headers[name]=value},
    status(code){this.statusCode=code;return this},
    json(body){this.body=body;return this}
  };
}

function validBody(){
  return{
    website:"",
    applicant:{
      full_name:"Calon Murid",nickname:"Murid",gender:"Laki-laki",birth_place:"Palembang",
      birth_date:"2019-01-01",nik:"1234567890123456",family_card_number:"6543210987654321",
      religion:"Islam",child_order:1,siblings_total:2,height_cm:null,weight_kg:null,
      address:"Alamat contoh",preschool:""
    },
    parents:{
      father:{name:"Ayah",nik:"1111111111111111",education:"SMA",occupation:"Pekerja",phone:"081234567890"},
      mother:{name:"Ibu",nik:"2222222222222222",education:"SMA",occupation:"Pekerja",phone:"081234567891"},
      guardian:{name:"",relationship:"",occupation:"",phone:""}
    },
    additional:{home_distance:"2 km",transport:"Jalan kaki",kip_kks:"Tidak",special_needs:"Tidak",information:""},
    documents:{birth_certificate:false,family_card:false,parent_id:false,photo:false,preschool_certificate:false,kip:false},
    declaration:true,privacy_consent:true
  };
}

function postRequest(body){
  return{method:"POST",headers:{"content-type":"application/json","content-length":"1000","x-forwarded-for":"203.0.113.5"},body:body};
}

test.beforeEach(function(){
  configureBackend();
});

test.afterEach(function(){
  envKeys.forEach(function(key){
    if(originalEnv[key]===undefined)delete process.env[key];
    else process.env[key]=originalEnv[key];
  });
  global.fetch=originalFetch;
});

test("valid registration is rate-limited then stored and returns its assigned number",async function(){
  const calls=[];
  global.fetch=async function(url,options){
    calls.push({url:url,options:options});
    if(url.endsWith("/rpc/consume_ppdb_rate_limit"))return mockResponse(true,200);
    return mockResponse([{registration_number:"PPDB-2027-00001"}],201);
  };
  const res=responseRecorder();
  await handler(postRequest(validBody()),res);
  assert.equal(res.statusCode,201);
  assert.equal(res.body.registration_number,"PPDB-2027-00001");
  assert.equal(calls.length,2);
  const stored=JSON.parse(calls[1].options.body);
  assert.equal(stored.applicant.full_name,"Calon Murid");
  assert.equal(stored.applicant.height_cm,null);
});

test("invalid identity data is rejected before contacting storage",async function(){
  let calls=0;
  global.fetch=async function(){calls++;return mockResponse(true,200)};
  const body=validBody();
  body.applicant.nik="not-a-valid-nik";
  const res=responseRecorder();
  await handler(postRequest(body),res);
  assert.equal(res.statusCode,400);
  assert.match(res.body.error,/16 digit/);
  assert.equal(calls,0);
});

test("submission requires the privacy consent checkbox",async function(){
  let calls=0;
  global.fetch=async function(){calls++;return mockResponse(true,200)};
  const body=validBody();
  body.privacy_consent=false;
  const res=responseRecorder();
  await handler(postRequest(body),res);
  assert.equal(res.statusCode,400);
  assert.match(res.body.error,/Persetujuan penggunaan data/);
  assert.equal(calls,0);
});

test("out-of-range optional measurements are rejected",async function(){
  let calls=0;
  global.fetch=async function(){calls++;return mockResponse(true,200)};
  const body=validBody();
  body.applicant.height_cm=400;
  const res=responseRecorder();
  await handler(postRequest(body),res);
  assert.equal(res.statusCode,400);
  assert.match(res.body.error,/rentang/);
  assert.equal(calls,0);
});

test("malformed JSON shapes receive an explicit client error",async function(){
  const res=responseRecorder();
  await handler({method:"POST",headers:{"content-type":"application/json"},body:"[]"},res);
  assert.equal(res.statusCode,400);
  assert.match(res.body.error,/objek JSON/);
});

test("rate-limited submissions are not written",async function(){
  let calls=0;
  global.fetch=async function(){calls++;return mockResponse(false,200)};
  const res=responseRecorder();
  await handler(postRequest(validBody()),res);
  assert.equal(res.statusCode,429);
  assert.equal(calls,1);
});

test("form stays unavailable if server secrets are not configured",async function(){
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  const res=responseRecorder();
  await handler({method:"GET",query:{availability:"1"},headers:{}},res);
  assert.equal(res.statusCode,200);
  assert.deepEqual(res.body,{available:false});
});

test("school can keep submissions closed after the backend is configured",async function(){
  process.env.PPDB_REGISTRATION_OPEN="false";
  let calls=0;
  global.fetch=async function(){calls++;return mockResponse([],200)};
  const res=responseRecorder();
  await handler({method:"GET",query:{availability:"1"},headers:{}},res);
  assert.deepEqual(res.body,{available:false});
  assert.equal(calls,0);
});

test("closed registration rejects submissions without contacting storage",async function(){
  process.env.PPDB_REGISTRATION_OPEN="false";
  let calls=0;
  global.fetch=async function(){calls++;return mockResponse(true,200)};
  const res=responseRecorder();
  await handler(postRequest(validBody()),res);
  assert.equal(res.statusCode,503);
  assert.match(res.body.error,/belum dibuka/);
  assert.equal(calls,0);
});

test("admin data requires an authenticated committee session",async function(){
  let calls=0;
  global.fetch=async function(){calls++;return mockResponse({},200)};
  const res=responseRecorder();
  await handler({method:"GET",query:{},headers:{}},res);
  assert.equal(res.statusCode,401);
  assert.equal(calls,0);
});

test("authenticated but non-allowlisted users cannot read applicant data",async function(){
  global.fetch=async function(){return mockResponse({email:"other@example.sch.id",email_confirmed_at:"2026-01-01T00:00:00Z"},200)};
  const res=responseRecorder();
  await handler({method:"GET",query:{},headers:{authorization:"Bearer test.jwt.token"}},res);
  assert.equal(res.statusCode,403);
});

test("allowlisted committee can read registrations after auth verification",async function(){
  const calls=[];
  global.fetch=async function(url){
    calls.push(url);
    if(url.endsWith("/auth/v1/user"))return mockResponse({email:"panitia@example.sch.id",email_confirmed_at:"2026-01-01T00:00:00Z"},200);
    return mockResponse([],200);
  };
  const res=responseRecorder();
  await handler({method:"GET",query:{},headers:{authorization:"Bearer test.jwt.token"}},res);
  assert.equal(res.statusCode,200);
  assert.deepEqual(res.body,{registrations:[]});
  assert.equal(calls.length,2);
});

test("committee status changes record status, reviewer, and notes",async function(){
  const calls=[];
  global.fetch=async function(url,options){
    calls.push({url:url,options:options});
    if(url.endsWith("/auth/v1/user"))return mockResponse({email:"panitia@example.sch.id",email_confirmed_at:"2026-01-01T00:00:00Z"},200);
    return mockResponse([{id:"123e4567-e89b-42d3-a456-426614174000",registration_number:"PPDB-2027-00001",status:"Diterima",reviewer_name:"Panitia",admin_notes:"Berkas lengkap",updated_at:"2026-07-01T00:00:00Z"}],200);
  };
  const res=responseRecorder();
  const req={
    method:"PATCH",
    headers:{authorization:"Bearer test.jwt.token","content-type":"application/json","content-length":"200"},
    body:{id:"123e4567-e89b-42d3-a456-426614174000",status:"Diterima",reviewer_name:"Panitia",admin_notes:"Berkas lengkap"}
  };
  await handler(req,res);
  assert.equal(res.statusCode,200);
  assert.equal(res.body.registration.reviewer_name,"Panitia");
  assert.deepEqual(JSON.parse(calls[1].options.body),{status:"Diterima",reviewer_name:"Panitia",admin_notes:"Berkas lengkap"});
});

test("public config exposes only the Supabase anon key",function(){
  const res=responseRecorder();
  configHandler({method:"GET",headers:{}},res);
  assert.equal(res.statusCode,200);
  assert.equal(res.body.anonKey,"public-test-key");
  assert.equal(Object.hasOwn(res.body,"serviceKey"),false);
});
