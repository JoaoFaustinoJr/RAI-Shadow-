# Shadow v4.9 — base oficial 4a7fa18, plano Spark

Candidato para o site exclusivo `shadowgoi`, projeto `rai-shadow-d32b5`. O HTML original foi identificado pelo hash Git `d21e44535d8847c54a6bbbeda50af98ea9044b5e`. CSS, tela de acesso, assets, service worker, autenticação, chaves e pareamento permanecem os mesmos. Não há Functions, Scheduler, TTL pago, alteração de infraestrutura ou mudança de plano.

A duração começa na primeira visualização do destinatário (texto/foto visível por um curto intervalo, áudio/vídeo no play e mídia única na abertura explícita). O Firestore fornece o horário, a primeira leitura é imutável e a expiração é independente do relógio do aparelho. Para mensagens antigas, `readAt` da versão anterior não é prova de visualização; conservamos essas mensagens até uma primeira visualização efetiva na nova versão. Mídia única já aberta mantém seu `openedAt`.

No Spark, a exclusão física ocorre quando um aplicativo autorizado está conectado, na sincronização ou nas verificações de limpeza. Sem aparelhos conectados, o ciphertext permanece no banco até a próxima sessão autorizada (ou ciclos de manutenção se houver grande histórico). Clientes autorizados que consultam a API fora do app podem obter o ciphertext enquanto ele não tiver sido apagado. O app não exibe o conteúdo vencido. A exclusão de documentos não apaga cópias externas/capturas/backups. Não é necessário ativar cobrança.

O cliente faz uma consulta de metadados expirados no máximo a cada minuto e reconcilia registros de primeira leitura cujo segundo timestamp não foi persistido a cada cinco minutos, em páginas de 50. Consomem leituras/exclusões do limite gratuito. As regras preservam as permissões originais fora de `shadow_messages`; exclusão manual de temporárias exige confirmação iniciada no servidor, para impedir a exclusão prematura por clientes antigos.

## Testar sem tocar na produção
```sh
node --test tests/expiry.test.cjs
npm install --prefix tests --no-audit --no-fund
firebase emulators:exec --only firestore --project demo-shadow-expiry "node --test tests/rules.test.cjs"
```

## Publicação controlada
Fechar o app nos dois aparelhos antes de publicar. Conferir se HTML do site oficial ainda corresponde ao blob base e regras de produção ao backup. Usar somente a configuração deste branch, conferir `site: shadowgoi` e ausência de functions. Fazer a publicação de regras primeiro, depois exclusivamente Hosting:
```sh
firebase deploy --only firestore:rules --project rai-shadow-d32b5 --config firebase.json
firebase deploy --only hosting --project rai-shadow-d32b5 --config firebase.json
```
Depois, abrir novamente os aparelhos e confirmar v4.9 na conversa. Teste com mensagem de 5 min: enviar, aguardar mais de 5 min sem destinatário visualizar, confirmar permanência, visualizar e contar 5 min, reabrir sem reinício, verificar exclusão. Repetir com mídia única e áudio. Não gerar chaves novas, desinstalar ou limpar dados do navegador. Se necessário, reverter o Hosting ao release anterior e as regras ao backup; não apagar históricos.


## v4.10 — reações
Na conversa, mantenha pressionada uma mensagem ou toque no botão ☺. Selecione uma das seis reações; toque na mesma novamente para remover. As reações são criptografadas com a chave já pareada, em campos independentes de cada participante, na própria mensagem. Não se aplicam a mídias de visualização única. Não alteram o prazo nem criam novos documentos. A sincronização usa a consulta existente. O limite do plano Spark continua: a exclusão física de mensagens temporárias ocorre na próxima sincronização de um cliente ativo, não por tarefa agendada.

## v4.10.1 — mais emojis
As seis reações iniciais permanecem; o botão Mais + oferece outras 24, carregadas ao expandir. A criptografia, campos, regras do Firestore, sincronização e expiração permanecem os mesmos. Para atualizar de v4.10, publique somente Hosting, no projeto `rai-shadow-d32b5` e site `shadowgoi`. Reabra ambos os aparelhos para que reconheçam as novas reações.
