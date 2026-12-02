# Transação vira recorrência

## Por quê

Uma pessoa pagou por Pix a 1ª de 4 parcelas de uma compra (nota "Roupa 1/4") e quis cadastrar a recorrência. O formulário começa vazio, sugere o mês atual como início e pede o nome exato do extrato: no mês
seguinte a contagem sai errada ("1 de 4" quando já é a 2ª) e o app não reconhece os pagamentos se o nome não bater.

## O que muda

Cada transação ganha um botão **"Tornar recorrente"**, que abre o formulário de recorrência já preenchido a partir dela:

- **Sentido:** saída para despesa/transferência de saída; entrada para receita/transferência de entrada.
- **Valor:** o valor da transação (absoluto). **Dia:** o dia da data da transação.
- **Nome no extrato (payeeMatch):** a descrição, sem o prefixo "Pix enviado/recebido" e afins, que o banco escreve de
  formas diferentes de um mês para o outro (ex.: "Pix enviado Fulano de Tal" vira "Fulano de Tal").
- **Nome:** a nota sem o "N/T"; sem nota, a descrição limpa. Cortado em 60 caracteres.
- **Parcelas:** se a nota ou a descrição tiver "N/T" (1 ≤ N ≤ T ≤ 120), vezes = T e o mês de início é o da transação
  menos N−1 meses. Sem "N/T", vezes fica vazio e o início é o mês da transação.
- A pessoa revisa e salva; nada é criado sem confirmar. O reconhecimento dos meses pagos é o que já existe (nome no extrato,
  mesmo sentido, valor ±2%), então a transação de origem conta como paga.

## Abordagens

1. **Pré-preencher o formulário existente no frontend (escolhida).** Sem migração nem endpoint novo; reaproveita a
   validação e o reconhecimento que já existem.
2. Vincular a recorrência ao id da transação no banco. Descartada: exige migração e não ganha nada, o reconhecimento por
   nome já marca a transação como paga.
3. Endpoint "criar a partir da transação" no backend. Descartada: a pessoa precisa revisar antes de salvar, então o
   formulário pré-preenchido resolve sem lógica nova no servidor.

## Fora do escopo

Parcelas de cartão ("3/10" vindas do banco): o banco já manda as parcelas e existe a troca de parcelas
(`installment_replacements`). Não mexe no backend nem no banco.

## Fica a cargo de quem implementa

Onde o botão aparece na linha da transação e como o formulário abre (no card de Recorrências ou num diálogo), seguindo
o padrão das outras ações da linha.
