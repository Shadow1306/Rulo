//====================================================
// BROKER
//====================================================

const broker =
"wss://a5cb399e4d6745dcae5e345ce42a5791.s1.eu.hivemq.cloud:8884/mqtt";

const options = {

    username:"Martin",

    password:"cafecafe08",

    clientId:"Panel_"+Math.random().toString(16).substring(2),

    clean:true,

    keepalive:60,

    reconnectPeriod:3000,

    connectTimeout:30000,

    protocolVersion:4

};

const client = mqtt.connect(broker,options);

//====================================================

const estado=document.getElementById("estado");

const lblLuz=document.getElementById("lblLuz");

const lblCampo=document.getElementById("lblCampo");

const lblSemaforo=document.getElementById("lblSemaforo");

const lblBuzzer=document.getElementById("lblBuzzer");

const historial=document.getElementById("historial");

//====================================================

client.on("connect",()=>{

    console.clear();

    console.log("Conectado");

    estado.innerHTML="🟢 Conectado";

    estado.className="conectado";

    client.subscribe("SEMAFORO/LUZ", {qos:1});

    client.subscribe("SEMAFORO/CAMPO", {qos:1});

    client.subscribe("SEMAFORO/ESTADO", {qos:1});

});

//====================================================

client.on("offline",()=>{

    estado.innerHTML="🔴 Offline";

    estado.className="desconectado";

});

client.on("reconnect",()=>{

    estado.innerHTML="🟡 Reconectando";

    estado.className="reconectando";

});

client.on("error",(e)=>{

    console.log(e);

});

//====================================================

client.on("message",(topic,message)=>{

    let dato=message.toString();

    agregarEvento(topic,dato);

    switch(topic){

        case "SEMAFORO/LUZ":

            if(dato=="LUZ") 
                lblLuz.innerHTML="☀️ Hay luz";

            else 
                lblLuz.innerHTML="🌙 Oscuridad";

            break;

        case "SEMAFORO/CAMPO":

            if(dato=="DETECTADO") 
                lblCampo.innerHTML="🧲 Detectado";

            else 
                lblCampo.innerHTML="Sin detectar";

            break;

        case "SEMAFORO/ESTADO":

            if(dato=="ROJO")
                lblSemaforo.innerHTML="🔴 Rojo";

            if(dato=="AMARILLO")
                lblSemaforo.innerHTML="🟡 Amarillo";

            if(dato=="VERDE")
                lblSemaforo.innerHTML="🟢 Verde";

        break;
    }

});

//====================================================

function agregarEvento(topic,dato){

    let hora=new Date().toLocaleTimeString();

    historial.innerHTML=
    "<p><b>"+hora+"</b> | "+topic+" → "+dato+"</p>"
    +historial.innerHTML;

}