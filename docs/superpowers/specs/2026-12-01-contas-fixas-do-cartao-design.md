# Contas fixas do cartão previstas sozinhas

## Por quê

Contas que todo mês caem no cartão de crédito (conta de celular, streaming, assinatura) não aparecem em lugar nenhum
antes de cobradas: a fatura prevista só tem parcelas "(n/m)", e "a pagar" e os Essenciais previstos só leem as
recorrências, que são da conta corrente. A pessoa quer saber todos os gastos futuros sem cadastrar nada, com um jeito
de desligar o que o app errou. O "tornar recorrente" não serve para o cartão (o reconhecimento só olha contas BANK e
a recorrência contaria em dobro com a fatura) e um botão em toda compra de cartão não faz sentido.

## Metas

- Toda cobrança de cartão que o app considera **conta fixa** é prevista sozinha:
  - na **fatura prevista** do cartão, nas faturas futuras dentro do horizonte das parcelas previstas
    (`CardForecastHorizon`, hoje + 3 meses);
  - nas despesas do ciclo em que a fatura vence (Panorama, planilha do mês), por estar na fatura prevista. *Revisado na
    revisão final: a primeira versão também listava em "a pagar" e nos Essenciais previstos, o que contava em dobro (ver
    abaixo).*
- A previsão some sozinha quando a cobrança real daquele mês chega do banco.
- Na linha de uma transação de cartão que é conta fixa, "conta fixa · desligar"; desligada, "religar".

## Fora do escopo / não-metas

- A Projeção não muda: já soma as contas fixas pelo histórico (média de 3 meses).
- Previsão do cheque especial não muda: quem sai da conta corrente é a fatura, não a conta do cartão.
- Contas fixas da conta corrente (Pix, débito) continuam nas recorrências e no "tornar recorrente".
- Nenhum botão "ligar" nas compras de cartão não detectadas: ligar uma conta não detectada é pela chave fixa/variável
  que já existe no Orçamento.

## Anti-metas (falharia mesmo funcionando)

- Contar a mesma cobrança duas vezes numa fatura (prevista + real) ou em "a pagar".
- Prever conta que a pessoa desligou, em qualquer tela.
- Uma compra comum de cartão ganhar botão ou previsão.

## Restrições

- Repositório público: nada de dados reais em código, testes ou docs.
- O sync recria as previsões a cada rodada (`RebuildCardForecasts` apaga tudo com `external_id` `finassist:%` e recria);
  a previsão nova segue o mesmo modelo, com prefixo próprio (ex.: `finassist:fixed:`).

## O que é "conta fixa" (uma regra só no app inteiro)

A chave da conta é a `expenseKey` (descrição normalizada) que o Orçamento e a Projeção já usam. Uma chave é fixa se:
1. tem regra manual em `expense_rules` → vale a regra (`FIXED` liga, `VARIABLE` desliga);
2. senão, a detecção de `looksFixed` (planning/budget.go) sobre a mesma janela que o Orçamento usa.

Só entram na previsão do cartão as chaves cuja cobrança mais recente foi num cartão de crédito (conta `CREDIT`), não
parcelas (`isInstallment`) e não previsões do próprio app.

**Valor previsto:** o da cobrança mais recente da chave. **Dia/cartão:** o mesmo cartão e o dia da cobrança mais
recente; a fatura é a que esse dia cairia, pela mesma regra de fechamento das cobranças reais.

**Só mensais** (decisão de quem desenhou): além de fixa, a chave precisa ter cobrança de cartão em cada um dos 2 últimos
meses fechados. Assinatura anual ou trimestral não entra (não daria para prever o mês certo).

## Por que não conta em dobro

O pagamento da fatura não entra como despesa da conta corrente: as despesas são as cobranças do cartão, uma a uma, no
ciclo em que a fatura delas vence, e isso inclui as linhas previstas pelo app. Por isso a conta fixa prevista **não**
entra em "a pagar": ela já está nas despesas do ciclo da fatura, e "a pagar" é descontado por cima delas (Panorama,
sobra da planilha, total dos Essenciais). Quando a cobrança real chega, a previsão daquele mês some da fatura e a real
toma o lugar dela.

## "Já foi cobrada" (some a previsão)

- Fatura prevista: a fatura X do cartão já tem lançamento real (não sintético) com a mesma chave → sem previsão nela.
  Tolerância (decisão de quem desenhou): uma cobrança real da chave a até 10 dias da data prevista também conta, mesmo
  que tenha caído na fatura vizinha, para o dia que varia perto do fechamento não duplicar.
- "A pagar"/Essenciais: o mesmo ciclo que as recorrências usam (`Cycles().Bounds`). Já tem cobrança real da chave no
  ciclo → não aparece. A data prevista é o dia da última cobrança no mês do ciclo, como `DebtDueIn`.

## Desligar e religar

- "desligar" grava `expense_rules(key, 'VARIABLE')`; "religar" apaga a regra manual da chave se a detecção a
  considera fixa, senão grava `FIXED`. Reusa o endpoint que o Orçamento já usa para a regra.
- Depois de desligar/religar, a fatura prevista se ajusta sem esperar o próximo sync (reconstruir as previsões na hora,
  ou excluí-las na leitura).
- O transaction JSON ganha o estado por transação, só para cobranças de cartão:
  `fixedBill: 'AUTO' | 'ON' | 'OFF' | null` (AUTO = detectada, ON = ligada à mão, OFF = desligada à mão; null = não é
  conta fixa nem foi desligada) e a `fixedKey`.
- Linha: `AUTO`/`ON` → "conta fixa · desligar"; `OFF` → "conta fixa desligada · religar"; `null` → nada. O "tornar
  recorrente" continua escondido em cartão.
- `OFF` só quando a detecção diz que é fixa e a regra manual diz `VARIABLE`. Regra `VARIABLE` numa chave que nunca seria
  detectada → `null` (nada na linha).
- Desligar vale para a chave inteira, em todo o app (Orçamento e Projeção também), inclusive cobranças da mesma chave
  na conta corrente: é a mesma regra fixa/variável. O botão diz isso no `title` ("deixa de ser conta fixa no app todo").
- Desempenho: a janela da detecção é a mesma do Orçamento; calcular uma vez por requisição/sync basta.

## Abordagens

1. **Automático com desligar, usando a regra fixa/variável do Orçamento (escolhida).** Nada a cadastrar, pega todas
   as contas fixas do cartão, e uma só regra decide o que é fixo no app inteiro (Orçamento, Projeção, previsões).
2. Recorrência com "paga com cartão X" e botão só nas cobranças detectadas como fixas. Descartada pela pessoa: quer
   tudo automático; exigiria cadastrar cada conta.
3. Automático sem desligar. Descartada: o app erra às vezes (assinatura cancelada ainda prevista por meses).

## Fica a cargo de quem implementa

- Onde calcular a lista de contas fixas do cartão (provavelmente uma função em `planning` reaproveitada pela previsão,
  por "a pagar" e pelo JSON de transações).
- Como a fatura prevista nova convive com o `insertBillGaps` (ajuste da fatura) sem virar ajuste nem duplicar.
- Textos exatos e estilo, seguindo os botões `tx-note-btn` da linha.
