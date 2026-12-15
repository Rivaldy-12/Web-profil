const{getConfig,isValidHttpsUrl,sendJson}=require("../lib/backend");

module.exports=function handler(req,res){
  if(req.method!=="GET"){
    res.setHeader("Allow","GET");
    return sendJson(res,405,{error:"Metode tidak diizinkan."});
  }
  const config=getConfig();
  if(!isValidHttpsUrl(config.url)||!config.anonKey){
    return sendJson(res,503,{error:"Konfigurasi pendaftaran belum tersedia."});
  }
  return sendJson(res,200,{supabaseUrl:config.url,anonKey:config.anonKey});
};
