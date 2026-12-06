# Guia: colocar o Meu Caixa no ar pelo iPhone

O arquivo `firebase-config.js` já vem preenchido com o seu projeto Firebase "Meu Caixa". Faltam estes passos.

## 1. No Firebase: ativar o login
1. Abra https://console.firebase.google.com e entre no projeto **Meu Caixa**.
2. Abra o menu (três linhas) e vá em **Build > Authentication** e toque em **Vamos começar**.
3. Em **Sign-in method**, escolha **E-mail/senha**, ative e salve.

## 2. No Firebase: criar o banco de dados e as regras
1. Vá em **Build > Firestore Database** e toque em **Criar banco de dados**.
2. Escolha a região (ex.: `southamerica-east1`, São Paulo) e o modo **produção**.
3. Abra a aba **Regras**, apague tudo, cole o conteúdo do arquivo `firestore.rules` e toque em **Publicar**.

## 3. Publicar o site (GitHub Pages, gratuito)
Até onde sei, dá para fazer tudo pelo Safari. Os nomes dos menus podem mudar um pouco.
1. No app **Arquivos** do iPhone, toque no `meu-caixa-site.zip` para descompactar.
2. Crie uma conta gratuita em https://github.com.
3. Toque em **New repository**, nome `meu-caixa`, marque **Public** e crie.
4. Toque em **uploading an existing file**, escolha **todos** os arquivos da pasta descompactada e toque em **Commit changes**.
5. Vá em **Settings > Pages**. Em **Source**, escolha **Deploy from a branch**, branch **main**, pasta **/ (root)**, e salve.
6. Em 1 ou 2 minutos o endereço aparece, no formato `https://SEUUSUARIO.github.io/meu-caixa/`.

O repositório é público, mas ele só tem o código do app. Seus dados ficam no Firebase e só você os vê.

## 4. Autorizar o endereço no Firebase
Em **Authentication > Settings > Domínios autorizados > Adicionar domínio**, cole `SEUUSUARIO.github.io` (sem `https://`).

## 5. Usar
1. Abra o endereço no **Safari** e toque em **Criar conta** (e-mail e senha, mínimo 6 caracteres).
2. Toque em **Compartilhar > Adicionar à Tela de Início**.
3. Em **Minhas imagens dos humores**, escolha as 5 imagens da galeria. Elas ficam só neste aparelho.

## Trazer os dados da versão anterior
Na versão antiga do app, use **Backup dos dados > Copiar backup**. Aqui, depois de entrar, cole em **Backup dos dados** e toque em **Restaurar do texto**.

## Bom saber
- Se o uso gratuito do Firebase estourar no mês, ele pausa até o mês seguinte. Para uso pessoal, é muito improvável.
- Não há recuperação dos dados pelo suporte. Faça um backup de vez em quando.
