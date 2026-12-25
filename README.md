# Metronome

PWA mobile-first per un metronomo preciso, installabile e disponibile offline.

## Avvio locale

Il service worker richiede un server HTTP. Per esempio:

```sh
python3 -m http.server 8080
```

Poi apri `http://localhost:8080`.

## Funzioni

- impostazione in BPM o millisecondi;
- tap tempo;
- misure configurabili con accenti forti o normali;
- suddivisioni, volume, vibrazione e flash;
- schermo mantenuto attivo durante l'esecuzione, quando supportato;
- persistenza locale delle preferenze;
- installazione PWA e funzionamento offline.


## Dominio pubblico

Sito: https://metronome.davidaffo.com/

GitHub Pages pubblica dal branch `master`, cartella `/`, con Custom domain `metronome.davidaffo.com`. Il file `CNAME` conserva il dominio nella sorgente pubblicata.

Su Cloudflare usare un CNAME `metronome` verso `davidaffo.github.io`, in modalità DNS only. Abilitare Enforce HTTPS su GitHub quando il certificato è disponibile. I percorsi relativi degli asset supportano la radice del nuovo dominio.

Il nuovo sottodominio ha un archivio del browser separato. I dati del vecchio indirizzo non migrano automaticamente: esportare quelli ancora disponibili e importarli dalla nuova app, quando la funzione è disponibile. Per usare il nuovo indirizzo come PWA, installare l’app dal nuovo dominio.
