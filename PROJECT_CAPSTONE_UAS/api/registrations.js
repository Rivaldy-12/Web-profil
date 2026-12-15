const{createHmac}=require("node:crypto");
const{getConfig,isValidHttpsUrl,sendJson,supabaseRequest,requireAdmin}=require("../lib/backend");

const REGISTRATION_FIELDS="id,registration_number,created_at,updated_at,status,reviewer_name,admin_notes,applicant,parents,additional,documents,declaration,privacy_consent";
const STATUSES=["Dalam Proses","Diterima","Ditolak"];

function isObject(value){
  return value!==null&&typeof value==="object"&&!Array.isArray(value);
}

function text(value,max,required){
  if(typeof value!=="string")return null;
  const result=value.trim();
  if((required&&!result)||result.length>max||/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(result))return null;
  return result;
}

function number(value,min,max){
  if(value===null||value===""||value===undefined)return null;
  const result=Number(value);
  if(!Number.isFinite(result)||result<min||result>max)return NaN;
  return result;
}

function validPhone(value){
  return typeof value==="string"&&/^[0-9+(). -]{8,20}$/.test(value)&&(value.match(/\d/g)||[]).length>=8;
}

function optionalText(value,max){
  return value===undefined||value===null?"":text(value,max,false);
}

function validateRegistration(body){
  if(!isObject(body)||!isObject(body.applicant)||!isObject(body.parents)||!isObject(body.additional)||!isObject(body.documents)){
    return{error:"Format formulir tidak valid."};
  }
  if(text(body.website,200,false)!=="")return{error:"Permintaan tidak valid."};
  const a=body.applicant,p=body.parents,d=body.additional,docs=body.documents;
  const applicant={
    full_name:text(a.full_name,120,true),nickname:optionalText(a.nickname,60),
    gender:text(a.gender,20,true),birth_place:text(a.birth_place,80,true),
    birth_date:text(a.birth_date,10,true),nik:text(a.nik,16,true),
    family_card_number:text(a.family_card_number,16,true),religion:text(a.religion,40,true),
    child_order:number(a.child_order,1,30),siblings_total:number(a.siblings_total,1,30),
    height_cm:number(a.height_cm,30,250),weight_kg:number(a.weight_kg,1,200),
    address:text(a.address,500,true),preschool:optionalText(a.preschool,160)
  };
  const requiredApplicantFields=["full_name","gender","birth_place","birth_date","nik","family_card_number","religion","child_order","siblings_total","address"];
  if(requiredApplicantFields.some(key=>applicant[key]===null))return{error:"Lengkapi identitas calon peserta didik dengan format yang benar."};
  if(!Number.isInteger(applicant.child_order)||!Number.isInteger(applicant.siblings_total))return{error:"Urutan anak dan jumlah anak dalam keluarga harus berupa bilangan bulat."};
  if(Number.isNaN(applicant.height_cm)||Number.isNaN(applicant.weight_kg))return{error:"Tinggi atau berat badan berada di luar rentang yang diperbolehkan."};
  if(!/^\d{16}$/.test(applicant.nik)||!/^\d{16}$/.test(applicant.family_card_number))return{error:"NIK dan nomor KK harus terdiri dari 16 digit."};
  if(!["Laki-laki","Perempuan"].includes(applicant.gender))return{error:"Pilih jenis kelamin yang tersedia."};
  if(!["Islam","Kristen Protestan","Katolik","Hindu","Buddha","Konghucu","Lainnya"].includes(applicant.religion))return{error:"Pilih agama yang tersedia."};
  if(!/^\d{4}-\d{2}-\d{2}$/.test(applicant.birth_date)||Number.isNaN(Date.parse(applicant.birth_date))||new Date(applicant.birth_date).toISOString().slice(0,10)!==applicant.birth_date||new Date(applicant.birth_date)>new Date())return{error:"Tanggal lahir tidak valid."};
  if(applicant.child_order>applicant.siblings_total)return{error:"Urutan anak tidak boleh melebihi jumlah anak dalam keluarga."};

  function parent(prefix){
    const result={
      name:text(p[prefix]&&p[prefix].name,120,true),
      nik:text(p[prefix]&&p[prefix].nik,16,true),
      education:text(p[prefix]&&p[prefix].education,80,true),
      occupation:text(p[prefix]&&p[prefix].occupation,100,true),
      phone:text(p[prefix]&&p[prefix].phone,20,true)
    };
    if(Object.values(result).some(value=>value===null)||!/^\d{16}$/.test(result.nik)||!validPhone(result.phone))return null;
    return result;
  }
  const father=parent("father"),mother=parent("mother");
  if(!father||!mother)return{error:"Lengkapi data ayah dan ibu; NIK harus 16 digit dan nomor telepon harus valid."};
  const guardianSource=isObject(p.guardian)?p.guardian:{};
  const guardian={
    name:optionalText(guardianSource.name,120),
    relationship:optionalText(guardianSource.relationship,80),
    occupation:optionalText(guardianSource.occupation,100),
    phone:optionalText(guardianSource.phone,20)
  };
  if(Object.values(guardian).some(value=>value===null)||guardian.phone&&!validPhone(guardian.phone))return{error:"Data wali atau nomor telepon wali tidak valid."};
  if(Object.values(guardian).some(Boolean)&&(!guardian.name||!guardian.relationship))return{error:"Lengkapi nama dan hubungan wali jika mengisi data wali."};

  const additional={
    home_distance:text(d.home_distance,80,true),transport:text(d.transport,100,true),
    kip_kks:text(d.kip_kks,10,true),special_needs:text(d.special_needs,10,true),
    information:optionalText(d.information,1000)
  };
  if(Object.values(additional).some(value=>value===null)||!["Ya","Tidak"].includes(additional.kip_kks)||!["Ya","Tidak"].includes(additional.special_needs))return{error:"Lengkapi data tambahan dengan pilihan yang valid."};
  const documentKeys=["birth_certificate","family_card","parent_id","photo","preschool_certificate","kip"];
  const documents={};
  for(const key of documentKeys){
    if(typeof docs[key]!=="boolean")return{error:"Status kelengkapan berkas tidak valid."};
    documents[key]=docs[key];
  }
  if(body.declaration!==true)return{error:"Pernyataan orang tua/wali harus disetujui."};
  if(body.privacy_consent!==true)return{error:"Persetujuan penggunaan data untuk PPDB harus diberikan."};
  return{data:{applicant:applicant,parents:{father:father,mother:mother,guardian:guardian},additional:additional,documents:documents,declaration:true,privacy_consent:true}};
}

function hasBackendConfig(config){
  return isValidHttpsUrl(config.url)&&Boolean(config.anonKey)&&Boolean(config.serviceKey)&&config.adminEmails.length>0&&config.rateLimitSecret.length>=32;
}

async function checkAvailability(config){
  if(!hasBackendConfig(config)||!config.registrationOpen)return{available:false};
  try{
    const response=await supabaseRequest(config,"/rest/v1/ppdb_registrations?select=id&limit=1");
    if(!response.ok){
      console.error("PPDB availability check failed with status",response.status);
      return{error:true};
    }
    return{available:true};
  }catch(error){
    console.error("PPDB availability check could not reach the database.");
    return{error:true};
  }
}

async function checkRateLimit(req,res,config){
  const forwarded=req.headers&&req.headers["x-forwarded-for"];
  const ip=typeof forwarded==="string"?forwarded.split(",")[0].trim():"";
  if(!ip){
    sendJson(res,503,{error:"Layanan pendaftaran belum dapat memverifikasi koneksi."});
    return false;
  }
  const ipHash=createHmac("sha256",config.rateLimitSecret).update(ip).digest("hex");
  let response;
  try{
    response=await supabaseRequest(config,"/rest/v1/rpc/consume_ppdb_rate_limit",{
      method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({p_ip_hash:ipHash})
    });
  }catch(error){
    console.error("PPDB rate limit service could not be reached.");
    sendJson(res,503,{error:"Layanan pendaftaran sedang tidak tersedia."});
    return false;
  }
  if(!response.ok){
    console.error("PPDB rate limit check failed with status",response.status);
    sendJson(res,503,{error:"Layanan pendaftaran sedang tidak tersedia."});
    return false;
  }
  let allowed;
  try{
    allowed=await response.json();
  }catch(error){
    sendJson(res,503,{error:"Layanan pendaftaran memberikan respons yang tidak valid."});
    return false;
  }
  if(allowed!==true){
    sendJson(res,429,{error:"Terlalu banyak percobaan. Silakan coba kembali beberapa saat lagi."});
    return false;
  }
  return true;
}

function readBody(req,res){
  const contentType=req.headers&&req.headers["content-type"]||"";
  const contentLength=Number(req.headers&&req.headers["content-length"]||0);
  if(!contentType.toLowerCase().includes("application/json")){
    sendJson(res,415,{error:"Permintaan harus menggunakan format JSON."});
    return null;
  }
  if(contentLength>40000){
    sendJson(res,413,{error:"Ukuran data formulir melebihi batas."});
    return null;
  }
  if(isObject(req.body))return req.body;
  if(typeof req.body==="string"){
    try{
      const body=JSON.parse(req.body);
      if(isObject(body))return body;
      sendJson(res,400,{error:"Data formulir harus berupa objek JSON."});
      return null;
    }catch(error){
      sendJson(res,400,{error:"Format data formulir tidak valid."});
      return null;
    }
  }
  sendJson(res,400,{error:"Data formulir tidak ditemukan."});
  return null;
}

module.exports=async function handler(req,res){
  const config=getConfig();
  if(req.method==="GET"&&req.query&&req.query.availability==="1"){
    const result=await checkAvailability(config);
    if(result.error)return sendJson(res,503,{error:"Layanan pendaftaran sedang tidak tersedia."});
    return sendJson(res,200,{available:result.available});
  }
  if(req.method==="POST"){
    if(!hasBackendConfig(config))return sendJson(res,503,{error:"Layanan pendaftaran belum dikonfigurasi oleh sekolah."});
    if(!config.registrationOpen)return sendJson(res,503,{error:"Pendaftaran PPDB online belum dibuka oleh sekolah."});
    const body=readBody(req,res);
    if(!body)return;
    const validation=validateRegistration(body);
    if(validation.error)return sendJson(res,400,{error:validation.error});
    if(!await checkRateLimit(req,res,config))return;
    let response;
    try{
      response=await supabaseRequest(config,"/rest/v1/ppdb_registrations?select=registration_number",{
        method:"POST",
        headers:{"Content-Type":"application/json",Prefer:"return=representation"},
        body:JSON.stringify(validation.data)
      });
    }catch(error){
      console.error("PPDB insert could not reach the database.");
      return sendJson(res,502,{error:"Data belum berhasil dikirim ke server sekolah. Silakan coba lagi atau hubungi sekolah."});
    }
    if(!response.ok){
      console.error("PPDB insert failed with status",response.status);
      return sendJson(res,502,{error:"Data belum berhasil disimpan. Silakan coba lagi atau hubungi sekolah."});
    }
    let rows;
    try{
      rows=await response.json();
    }catch(error){
      console.error("PPDB insert response could not be read.");
      return sendJson(res,502,{error:"Server belum dapat memastikan nomor pendaftaran. Hubungi sekolah sebelum mengirim ulang."});
    }
    if(!Array.isArray(rows)||!rows[0]||typeof rows[0].registration_number!=="string"){
      console.error("PPDB insert response did not contain a registration number.");
      return sendJson(res,502,{error:"Server belum dapat memastikan nomor pendaftaran. Hubungi sekolah sebelum mengirim ulang."});
    }
    return sendJson(res,201,{registration_number:rows[0].registration_number});
  }
  if(req.method==="GET"){
    if(!await requireAdmin(req,res,config))return;
    let response;
    try{
      response=await supabaseRequest(config,"/rest/v1/ppdb_registrations?select="+REGISTRATION_FIELDS+"&order=created_at.desc&limit=300");
    }catch(error){
      console.error("Admin registration list could not reach the database.");
      return sendJson(res,502,{error:"Data pendaftar tidak dapat dimuat."});
    }
    if(!response.ok){
      console.error("Admin registration list failed with status",response.status);
      return sendJson(res,502,{error:"Data pendaftar tidak dapat dimuat."});
    }
    let rows;
    try{
      rows=await response.json();
    }catch(error){
      return sendJson(res,502,{error:"Respons data pendaftar tidak valid."});
    }
    return sendJson(res,200,{registrations:rows});
  }
  if(req.method==="PATCH"){
    if(!await requireAdmin(req,res,config))return;
    const body=readBody(req,res);
    if(!body)return;
    const id=text(body.id,36,true);
    const status=text(body.status,20,true);
    const reviewerName=text(body.reviewer_name,120,true);
    const adminNotes=optionalText(body.admin_notes,2000);
    if(!id||! /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)||!STATUSES.includes(status)||!reviewerName||adminNotes===null)return sendJson(res,400,{error:"Perubahan status, nama petugas, atau catatan tidak valid."});
    let response;
    try{
      response=await supabaseRequest(config,"/rest/v1/ppdb_registrations?id=eq."+encodeURIComponent(id)+"&select=id,registration_number,status,reviewer_name,admin_notes,updated_at",{
        method:"PATCH",
        headers:{"Content-Type":"application/json",Prefer:"return=representation"},
        body:JSON.stringify({status:status,reviewer_name:reviewerName,admin_notes:adminNotes})
      });
    }catch(error){
      console.error("Admin registration update could not reach the database.");
      return sendJson(res,502,{error:"Perubahan pendaftaran tidak dapat disimpan."});
    }
    if(!response.ok){
      console.error("Admin registration update failed with status",response.status);
      return sendJson(res,502,{error:"Perubahan pendaftaran tidak dapat disimpan."});
    }
    let rows;
    try{
      rows=await response.json();
    }catch(error){
      return sendJson(res,502,{error:"Respons perubahan pendaftaran tidak valid."});
    }
    if(!Array.isArray(rows)||!rows[0])return sendJson(res,404,{error:"Data pendaftar tidak ditemukan."});
    return sendJson(res,200,{registration:rows[0]});
  }
  res.setHeader("Allow","GET, POST, PATCH");
  return sendJson(res,405,{error:"Metode tidak diizinkan."});
};
