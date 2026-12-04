# Changelog

## 2.0.3
- Sugestões de CD calculadas pelo modificador do personagem no teste escolhido (ex.: Ocultismo +59 → Normal 70), com a chance de sucesso de cada dificuldade. Com vários personagens usa a média, e a dica mostra a chance de cada um. Sem teste escolhido, continua a tabela por nível.

## 2.0.2
- Dado do Destino: os dados e os cartões de jogador não ficam mais espremidos (o Foundry V14 fixa a altura dos botões).
- Configurações do módulo com nome e descrição traduzidos sem precisar reiniciar o Foundry.
- O aviso de "todos rolaram" agora diz o nome e o resultado quando o pedido foi para um só jogador.

## 2.0.1
- Corrige a janela aparecendo só com um hexágono preto: o estilo volta a se chamar styles/style.css (o Foundry guarda o caminho antigo até reiniciar).

## 2.0.0
Refeito do zero no visual dos módulos novos, mantendo a lógica de rolagem da 1.x.
- **Janela do Mestre nova:** jogadores em cartões com retrato, nível e status online; grade de testes com ícone e modificador de cada personagem; busca e categorias (Percepção, Resistências, Perícias, Saberes).
- **CD com sugestões:** no PF2e, CDs por nível do grupo (Muito fácil a Incrível); no D&D5e, CDs clássicas. Opção de mostrar ou esconder a CD dos jogadores.
- **Secreto:** rolagem às cegas, só o Mestre vê o resultado.
- **Recado** para os jogadores e **pedidos recentes** para repetir com um clique.
- **Aviso do jogador** animado no centro da tela, com dado girando, chips de CD/fortuna/bônus e o modificador do personagem. "Depois" guarda numa plaquinha no topo.
- **Cartão no chat ao vivo:** quem está aguardando, quem deixou para depois, total e grau de sucesso de cada um, barra de progresso, botões Lembrar e Encerrar.
- **Efeitos no canvas (PIXI):** círculo rúnico nos tokens que devem rolar e estouro na cor do resultado.
- **Dado do Destino** com sorteio em roleta.
- Integração com o Ateliê (ações, botão na ficha). A API `openRequestDialog` continua igual.
- Idiomas: português e inglês (automático pelo Foundry ou escolhido no módulo).

## 1.1.0
- Dado do Destino, vantagem/desvantagem e bônus do Mestre.
