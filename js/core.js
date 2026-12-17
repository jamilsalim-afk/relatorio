function normalizarTexto(txt){
    return (txt || "")
        .toString()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "") // remove acentos
        .replace(/\s+/g, " ") // espaços duplos
        .trim()
        .toUpperCase();
}
  
function isFeriado(d){return FERIADOS.includes(d);}

function parseCSV(text){
return text.split(/\r?\n/).map(l=>{
let r=[],c='',q=false;
for(let i=0;i<l.length;i++){
let ch=l[i];
if(ch=='"') q=!q;
else if(ch==','&&!q){r.push(c.trim());c='';}
else c+=ch;
}
r.push(c.trim());
return r;
});
}

function aplicarPreenchimentoParaBaixo(data) {
    // Começa de 1 para pular o cabeçalho
    let ultimaData = "";
    let ultimoHorario = "";

    for (let i = 1; i < data.length; i++) {
        let row = data[i];
        // Coluna 0 = Data, Coluna 1 = Horário (ajuste se a ordem for diferente no seu CSV)
        if (row[0] && row[0].trim() !== "") ultimaData = row[0];
        else row[0] = ultimaData;

        if (row[1] && row[1].trim() !== "") ultimoHorario = row[1];
        else row[1] = ultimoHorario;
    }
    return data;
}

function ordenarDatasBR(arr){
return arr.sort((a,b)=>{
const pa=a.split('/'),pb=b.split('/');
return new Date(pa[2],pa[1]-1,pa[0]) - new Date(pb[2],pb[1]-1,pb[0]);
});
}

function getSemanaAtual(){
  const hoje = new Date();

  // segunda-feira da semana atual.
  // No DOMINGO vale a semana que começa no dia seguinte (domingo não tem
  // aula) — a mesma regra das datas da planilha e da aba Laboratórios.
  const dia = hoje.getDay(); // 0 = domingo
  const diff = hoje.getDate() - dia + 1;

  const segunda = new Date(hoje.setDate(diff));

  const d = String(segunda.getDate()).padStart(2,'0');
  const m = String(segunda.getMonth()+1).padStart(2,'0');
  const a = segunda.getFullYear();

  return `${d}/${m}/${a}`;
}

/* =====================================================
   O QUE CONTA COMO AULA
   Só a célula "DISCIPLINA - PROFESSOR". Não contam:
   intervalo, reserva ensino, estudos individuais, PPS,
   reunião, CAED, eventos, nome da turma e "*".
   Recuperação [REC] e exame [EX] CONTAM: são aulas
   ministradas (mesma regra da RAD).
===================================================== */
// v26 (item AD): no código ficam só as palavras de estrutura do horário;
// as atividades da instituição (reserva ensino, PPS, reunião…) vêm da aba MARCACOES
const NAO_E_AULA = ["INTERVALO", "ALMOCO", "JANTAR", "EVENTO", "FERIADO", "RECESSO"];

function ehAulaValida(valor) {
    const v = (valor || "").toString().trim();
    if (!v.includes(" - ")) return false;
    const [disc, prof] = v.split(" - ").map(s => (s || "").trim());
    if (!disc || !prof) return false;
    const d = normalizarTexto(disc);
    if (NAO_E_AULA.includes(d)) return false;
    if (typeof MARC_TAB !== "undefined" && MARC_TAB.some(m => !m.conta && m.norm === d)) return false;
    if (typeof regra_naoEhAula === "function" && regra_naoEhAula(d)) return false;   // v24: planilha REGRAS
    return true;
}
