# Shadow v4.12 — expiração após visualização

**Candidato, não publicado.** Destino exclusivamente `rai-shadow-d32b5`, site `shadowgoi`. O código mantém o canal, criptografia, pareamento, regras de acesso, tema e as durações de 5 minutos, 1 hora e 24 horas.

- O destinatário confirma a leitura por conteúdo visível na conversa em primeiro plano; áudio/vídeo começam no play, mídia única no consumo explícito. Notificação, envio, decriptação fora da tela e mensagem própria não iniciam o relógio.
- `firstViewedAt` é imutável e recebe REQUEST_TIME; para visualização única, `openedAt`. O relógio usa readTime da consulta ao Firestore. `expiresAt` é validado pelas regras; o gatilho de servidor repara a segunda escrita se o dispositivo fechar.
- `readAt` antigo era atribuído pelo carregamento de mensagens, mesmo fora da tela. Por segurança, não é considerado prova de visualização para temporárias legadas: as que ainda existem aguardam a próxima visualização efetiva. Mídia única já consumida conserva `openedAt`. Mensagens permanentes não adquirem TTL.
- O cliente remove mensagens vencidas e revoga URLs de mídia. A função agendada elimina documentos vencidos mesmo com os aparelhos fechados, normalmente na próxima execução (intervalo de um minuto; atrasos e backlog são possíveis). Até a exclusão no servidor, um cliente REST autorizado pode tecnicamente obter ciphertext; não é garantia contra capturas, cópias externas ou backups. A reação é um documento criptografado independente, recebe seu próprio recibo quando exibida; o alvo apagado deixa de exibir suas reações.
- O novo fluxo de apagar manualmente solicita uma confirmação temporária no servidor. As regras rejeitam DELETE direto de mensagem temporária não vencida, inclusive no código antigo (exceto mídia única já consumida), evitando a antiga limpeza por envio. Reabrir o PWA em ambos aparelhos depois da atualização.
- A função usa o Firebase Cloud Functions v2 e Cloud Scheduler, que exigem o plano Blaze e podem gerar custos. Não alterar o plano, região ou criar infraestrutura sem autorização expressa. Não ativar política TTL nativa sem verificar políticas já existentes; não é necessária para o job.

## Verificação sem produção

```sh
node --test tests/expiry.test.cjs
npm install --prefix tests
npx firebase-tools emulators:exec --only firestore --project demo-shadow-expiry "node --test tests/rules.test.cjs"
```

O segundo comando depende do emulador local e de Java compatível. O ID demo evita conexão à produção. Executar testes adicionais em dois dispositivos: enviar mensagem 5 min, esperar >5 min sem abrir, abrir fora/na tela, confirmar contagem e que reabrir não reinicia, fechar ambos e confirmar remoção após a execução do job; repetir mídia única, áudio e bloqueio de acesso. Usar apenas dados de teste.

## Publicação (somente depois dos testes e da autorização para infraestrutura)

1. Confirmar pelo console as regras, versão publicada, região do Firestore, plano, funções existentes e conexão do Hosting `shadowgoi`. Comparar com `main` e preservar qualquer divergência.
2. Verificar funções e permissões existentes. Confirmar local de implantação do gatilho e do job. Instalar dependências de Functions e revisar custos. Não alterar dados ou regras de outro projeto.
3. Publicar as regras e as funções coordenadamente, depois somente o Hosting `shadowgoi` (configuração explicitamente fixa o site). Usar sempre `--project rai-shadow-d32b5`; nunca o site padrão. Comandos previstos: `firebase deploy --only firestore:rules,functions:shadow-expiration --project rai-shadow-d32b5` e `firebase deploy --only hosting --project rai-shadow-d32b5`.
4. Verificar versão v4.12, regras e testes de ponta a ponta, além do job executando sem erros. Atualizar as instalações PWA. Mensagens de visualização única legadas já abertas receberão expiresAt quando consultadas pelo cliente; inventariar exclusivamente metadados dos documentos antigos fora da janela dos 100 mais recentes antes de decidir se é necessário backfill. Não realizar migração destrutiva sem validar o histórico.
