/* =====================================================
   instituicoes.js — VÁRIAS INSTITUIÇÕES NUM SÓ SAGA (item I)

   Um só código e um só endereço; cada instituição tem a
   própria planilha mestra e o próprio Apps Script.
   • Com UMA instituição na lista, nada muda: abre direto.
   • Com MAIS DE UMA, a primeira visita mostra a lista
     suspensa "Escolha a instituição"; o navegador lembra
     a escolha; o botão "Trocar instituição" fica no rodapé.
   • Links e QR Codes levam ?inst=sigla e abrem direto.

   Para incluir uma instituição, acrescente um item abaixo.
   Os dados dela (nome, endereço, datas, feriados...) vêm
   das planilhas indicadas na planilha mestra DELA.
===================================================== */

const INSTITUICOES = [
    {
        sigla: "principal",                  // v26: com uma instituição só, a sigla e o nome não aparecem
        nome: "",                            // (o nome mostrado vem da aba INSTITUICAO)
        planilhaMestra: CONFIG_URL,          // config.js
        api: API_AREA_RESTRITA               // config.js
    }
    // { sigla: "outra", nome: "Instituição X – Campus Y",
    //   planilhaMestra: "https://docs.google.com/spreadsheets/d/.../edit?gid=0",
    //   api: "https://script.google.com/macros/s/.../exec" },
];

const CHAVE_INST = "saga-instituicao";

function instituicaoAtual() {
    if (INSTITUICOES.length <= 1) return null;          // uma só: sem parâmetro nos links
    const sig = window.__instAtual;
    return INSTITUICOES.find(i => i.sigla === sig) || null;
}

function aplicarInstituicao(inst) {
    window.__instAtual = inst.sigla;
    CONFIG_URL = inst.planilhaMestra;
    API_AREA_RESTRITA = inst.api || "";
    try { localStorage.setItem(CHAVE_INST, inst.sigla); } catch (e) {}
}

(function escolherInstituicao() {
    if (!INSTITUICOES.length) return;
    if (INSTITUICOES.length === 1) { aplicarInstituicao(INSTITUICOES[0]); return; }

    const pedida = new URLSearchParams(location.search).get("inst");
    let guardada = null;
    try { guardada = localStorage.getItem(CHAVE_INST); } catch (e) {}
    const achada = INSTITUICOES.find(i => i.sigla === (pedida || guardada));
    if (achada) aplicarInstituicao(achada);

    // sem escolha: mostra a lista antes de carregar o sistema (base.js espera)
    window.__esperarInstituicao = achada ? null : new Promise(resolve => {
        document.addEventListener("DOMContentLoaded", () => {
            const dlg = document.createElement("dialog");
            dlg.className = "a11y-dialogo dialogo-login";
            dlg.setAttribute("aria-labelledby", "instTitulo");
            dlg.innerHTML = `
              <form method="dialog">
                <div class="a11y-cabeca"><h2 id="instTitulo">Escolha a instituição</h2></div>
                <div class="a11y-corpo" style="display:flex;flex-direction:column;gap:.75rem">
                  <label class="campo" for="instSel"><span class="campo-rotulo">Instituição</span>
                    <select id="instSel">${INSTITUICOES.map(i => `<option value="${i.sigla}">${i.nome}</option>`).join("")}</select>
                  </label>
                  <button class="btn-pdf" type="submit">Entrar no SAGA</button>
                  <p class="comp-dica">O navegador vai lembrar a sua escolha.</p>
                </div>
              </form>`;
            document.body.appendChild(dlg);
            dlg.addEventListener("cancel", e => e.preventDefault());
            dlg.querySelector("form").addEventListener("submit", () => {
                aplicarInstituicao(INSTITUICOES.find(i => i.sigla === dlg.querySelector("#instSel").value));
                dlg.remove();
                resolve();
            });
            dlg.showModal();
        });
    });

    // botão "Trocar instituição" no rodapé
    document.addEventListener("DOMContentLoaded", () => {
        const rod = document.querySelector(".saga-footer");
        if (!rod || document.getElementById("btnTrocarInst")) return;
        const b = document.createElement("button");
        b.id = "btnTrocarInst"; b.type = "button"; b.className = "btn-secundario";
        b.textContent = "Trocar instituição";
        b.onclick = () => { try { localStorage.removeItem(CHAVE_INST); } catch (e) {} location.href = location.pathname; };
        rod.appendChild(b);
    });
})();
