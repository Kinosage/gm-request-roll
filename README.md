# GM Request Roll

O Mestre pede um teste, cada jogador recebe um aviso na tela e rola pela janela do próprio sistema (podendo pôr modificadores). O chat acompanha tudo ao vivo.

## Como usar
- **Mestre:** botão de dado d20 nos controles de Tokens (ou pelo Ateliê). Escolha os jogadores, o teste, a CD e envie.
- **Jogador:** clique em **Rolar** no aviso. Se escolher **Depois**, o pedido fica numa plaquinha no topo da tela e no botão Rolar do cartão do chat.

## Recursos
- Grade de testes com modificador de cada personagem, busca e categorias.
- CD sugerida pelo nível do grupo (PF2e), mostrar/esconder CD, Fortuna/Infortúnio (Vantagem/Desvantagem no D&D5e), bônus do Mestre, rolagem secreta e recado.
- Cartão no chat com status de cada jogador, total, grau de sucesso, Lembrar e Encerrar.
- Efeitos nos tokens: círculo rúnico enquanto deve a rolagem e estouro na cor do resultado.
- Dado do Destino (regra extra nas configurações) com sorteio.

## API
```js
const api = game.modules.get("gm-request-roll").api;
api.openRequestDialog();                       // abre a janela
api.openRequestDialog({ actorId, kind: "skill", slug: "athletics", dc: 20 });
api.request({ userIds: [...], kind: "save", slug: "will", dc: 22, secret: true });
api.openFateDialog();
api.remind(); api.close();                     // último pedido
```

Sistemas: PF2e e D&D5e. Foundry V13 e V14.
