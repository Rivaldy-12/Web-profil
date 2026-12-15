function getConfig(){
  return{
    url:(process.env.SUPABASE_URL||"").replace(/\/+$/,""),
    anonKey:process.env.SUPABASE_ANON_KEY||"",
    serviceKey:process.env.SUPABASE_SERVICE_ROLE_KEY||"",
    rateLimitSecret:process.env.RATE_LIMIT_SECRET||"",
    registrationOpen:process.env.PPDB_REGISTRATION_OPEN==="true",
    adminEmails:(process.env.SCHOOL_ADMIN_EMAILS||"").split(",").map(function(email){return email.trim().toLowerCase()}).filter(Boolean)
  };
}

function isValidHttpsUrl(value){
  try{
    var url=new URL(value);
    return url.protocol==="https:"||url.hostname==="localhost";
  }catch(error){
    return false;
  }
}

function sendJson(res,status,body){
  res.setHeader("Content-Type","application/json; charset=utf-8");
  res.setHeader("Cache-Control","no-store");
  res.setHeader("X-Content-Type-Options","nosniff");
  res.status(status).json(body);
}

async function supabaseRequest(config,path,options){
  var headers=Object.assign({
    apikey:config.serviceKey,
    Authorization:"Bearer "+config.serviceKey,
    Accept:"application/json"
  },options&&options.headers||{});
  return fetch(config.url+path,Object.assign({},options||{},{headers:headers}));
}

async function requireAdmin(req,res,config){
  if(!config.url||!config.anonKey||!config.serviceKey||!config.adminEmails.length){
    sendJson(res,503,{error:"Layanan panitia belum dikonfigurasi."});
    return false;
  }
  var authorization=req.headers&&req.headers.authorization||"";
  var match=authorization.match(/^Bearer\s+([A-Za-z0-9._~-]+)$/i);
  if(!match){
    sendJson(res,401,{error:"Silakan masuk dengan akun panitia."});
    return false;
  }
  var response;
  try{
    response=await fetch(config.url+"/auth/v1/user",{headers:{apikey:config.anonKey,Authorization:"Bearer "+match[1],Accept:"application/json"}});
  }catch(error){
    sendJson(res,502,{error:"Layanan autentikasi tidak dapat dihubungi."});
    return false;
  }
  if(!response.ok){
    sendJson(res,401,{error:"Sesi panitia tidak valid atau telah kedaluwarsa."});
    return false;
  }
  var user;
  try{
    user=await response.json();
  }catch(error){
    sendJson(res,502,{error:"Respons autentikasi tidak dapat dibaca."});
    return false;
  }
  var email=typeof user.email==="string"?user.email.toLowerCase():"";
  if(!email||(!user.email_confirmed_at&&!user.confirmed_at)||!config.adminEmails.includes(email)){
    sendJson(res,403,{error:"Akun ini tidak memiliki akses panitia."});
    return false;
  }
  return true;
}

module.exports={getConfig:getConfig,isValidHttpsUrl:isValidHttpsUrl,sendJson:sendJson,supabaseRequest:supabaseRequest,requireAdmin:requireAdmin};
