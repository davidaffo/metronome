# Tempo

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
