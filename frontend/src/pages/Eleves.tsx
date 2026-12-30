/**
 * Lot 25 : Administration › Élèves. Réservé à l'admin (le serveur le vérifie : organisations/vues_eleves.py).
 *
 * La liste se filtre par recherche (nom, prénom, numéro), classe, statut et « mot de passe oublié ». « Gérer » ouvre
 * la fiche d'un élève : modifier ses informations, ses classes, lui donner un mot de passe provisoire (montré une
 * seule fois, avec un message WhatsApp prêt), le suspendre, l'archiver ou le supprimer définitivement.
 *
 * React : la recherche attend 300 ms après la dernière touche avant d'interroger le serveur (useEffect + minuterie
 * annulée à chaque frappe), pour ne pas envoyer une requête par lettre en 3G.
 */
import { AccordHibou, AccordIA } from './AideIA'
import { useEffect, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { api } from '../api/client'
import type { EleveAdmin, GroupeAdmin } from '../api/types'
import { Cadre, Chargement, MessageErreur, useDonnees, Vide } from '../composants/communs'
import { lienWhatsApp } from '../utilitaires'

const STATUTS: Record<EleveAdmin['statut'], string> = {
  actif: 'Actif', en_attente: 'En attente', suspendu: 'Suspendu', archive: 'Archivé',
}

export function messageMotDePasse(e: Pick<EleveAdmin, 'prenom' | 'telephone'>, mdp: string): string {
  return `Bonjour ${e.prenom}, voici ton mot de passe provisoire MathNexus : ${mdp}\n`
    + `Connecte-toi sur https://app.mathnexus.net/connexion avec ton numéro (${e.telephone}). `
    + 'Il est valable 7 jours. Tu choisiras ensuite ton propre mot de passe : retiens-le, le provisoire ne marchera plus.'
}

/** Ce qu'on tape pour confirmer une suppression : majuscules et espaces en trop ne comptent pas (comme le serveur). */
export function confirmationValide(saisie: string, e: Pick<EleveAdmin, 'prenom' | 'nom'>): boolean {
  const n = (t: string) => t.split(/\s+/).filter(Boolean).join(' ').toLocaleLowerCase('fr')
  return n(saisie) !== '' && n(saisie) === n(`${e.prenom} ${e.nom}`)
}

export function PageEleves() {
  const [params, setParams] = useSearchParams()
  const [saisie, setSaisie] = useState(params.get('q') ?? '')
  const q = params.get('q') ?? ''
  const groupe = params.get('groupe') ?? ''
  const statut = params.get('statut') ?? ''
  const demande = params.get('demande') === '1'

  function changer(cle: string, valeur: string) {
    const p = new URLSearchParams(params)
    if (valeur) p.set(cle, valeur); else p.delete(cle)
    setParams(p, { replace: true })
  }
  useEffect(() => {
    const minuterie = setTimeout(() => { if (saisie !== q) changer('q', saisie.trim()) }, 300)
    return () => clearTimeout(minuterie)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saisie])

  const recherche = new URLSearchParams()
  if (q) recherche.set('q', q)
  if (groupe) recherche.set('groupe', groupe)
  if (statut) recherche.set('statut', statut)
  if (demande) recherche.set('demande', '1')
  const liste = useDonnees(() => api.get<EleveAdmin[]>(`admin/eleves/?${recherche}`), [recherche.toString()])
  const classes = useDonnees(() => api.get<GroupeAdmin[]>('admin/groupes/'), [])

  return (
    <Cadre titre="Élèves">
      <p className="discret">Les comptes des élèves de toutes les classes. Les profs et l’admin se gèrent ailleurs (Profs, Sécurité du compte).</p>
      <div className="carte liste-eleves-admin">
        <div className="barre-filtres" role="search" aria-label="Chercher un élève">
          <input type="search" aria-label="Chercher un élève" placeholder="Nom, prénom ou numéro"
            value={saisie} onChange={(e) => setSaisie(e.target.value)} />
          <select aria-label="Classe" value={groupe} onChange={(e) => changer('groupe', e.target.value)}>
            <option value="">Toutes les classes</option>
            {(classes.donnees ?? []).filter((c) => !c.archive).map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}
          </select>
          <select aria-label="Statut" value={statut} onChange={(e) => changer('statut', e.target.value)}>
            <option value="">Actifs, en attente, suspendus</option>
            {Object.entries(STATUTS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          <label className="case"><input type="checkbox" checked={demande} onChange={(e) => changer('demande', e.target.checked ? '1' : '')} /> Mot de passe oublié</label>
        </div>
        {liste.chargement && !liste.donnees && <Chargement />}
        <MessageErreur erreur={liste.erreur} onReessayer={liste.recharger} />
        {liste.donnees && (
          <VueEleves eleves={liste.donnees} classes={classes.donnees ?? []} recharger={liste.recharger}
            filtre={Boolean(q || groupe || statut || demande)} />
        )}
      </div>
    </Cadre>
  )
}

export function VueEleves({ eleves, classes, recharger, filtre }: {
  eleves: EleveAdmin[]; classes: GroupeAdmin[]; recharger: () => void; filtre: boolean
}) {
  const [ouvert, setOuvert] = useState<string | null>(null)
  if (eleves.length === 0) {
    return <Vide titre={filtre ? 'Aucun élève ne correspond' : 'Aucun élève pour l’instant'}
      texte={filtre ? 'Change la recherche ou les filtres.' : 'Les élèves s’inscrivent avec le code de leur classe (Classes).'} />
  }
  return (
    <>
      <p className="discret compte-liste" role="status">{eleves.length} élève{eleves.length > 1 ? 's' : ''}</p>
      <ul className="liste-eleves">
        {eleves.map((e) => (
          <li key={e.id} className={`ligne-eleve${e.demande_mot_de_passe ? ' a-traiter' : ''}`}>
            <div className="ligne-eleve-tete">
              <span className="avatar" aria-hidden="true">{(e.prenom[0] ?? '') + (e.nom[0] ?? '')}</span>
              <div className="ligne-eleve-nom">
                <strong>{e.prenom} {e.nom}</strong>
                <span className="discret">{e.telephone} · {e.classes.map((c) => c.nom).join(', ') || 'aucune classe'}</span>
              </div>
              <span className="etiquettes">
                {e.demande_mot_de_passe && <span className="etiquette alerte">Mot de passe oublié</span>}
                {e.mineur && <span className="etiquette">Mineur</span>}
                {e.statut !== 'actif' && <span className="etiquette">{STATUTS[e.statut]}</span>}
              </span>
              <button type="button" className="btn ghost petit" aria-expanded={ouvert === e.id}
                aria-label={`Gérer ${e.prenom} ${e.nom}`} onClick={() => setOuvert(ouvert === e.id ? null : e.id)}>
                Gérer
              </button>
            </div>
            {ouvert === e.id && <FicheEleve eleve={e} classes={classes} recharger={recharger} fermer={() => setOuvert(null)} />}
          </li>
        ))}
      </ul>
    </>
  )
}

export function FicheEleve({ eleve: e, classes, recharger, fermer }: {
  eleve: EleveAdmin; classes: GroupeAdmin[]; recharger: () => void; fermer: () => void
}) {
  const [erreur, setErreur] = useState<Error | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const [mineur, setMineur] = useState(e.mineur)
  const [mdp, setMdp] = useState<string | null>(null)
  const [suppression, setSuppression] = useState<string | null>(null)
  const [occupe, setOccupe] = useState(false)

  async function agir(f: () => Promise<unknown>, message?: string) {
    setErreur(null); setNote(null); setOccupe(true)
    try {
      await f()
      if (message) setNote(message)
      recharger()
    } catch (err) {
      setErreur(err as Error)
    } finally {
      setOccupe(false)
    }
  }
  function enregistrer(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault()
    const f = new FormData(ev.currentTarget)
    void agir(() => api.patch(`admin/eleves/${e.id}/`, {
      prenom: f.get('prenom'), nom: f.get('nom'), telephone: f.get('telephone'),
      mineur, telephone_parent: mineur ? f.get('telephone_parent') : '',
    }), 'Modifications enregistrées.')
  }
  const autres = classes.filter((c) => !c.archive && !e.classes.some((x) => x.id === c.id))
  const base = `admin/eleves/${e.id}`

  return (
    <div className="fiche-eleve">
      <MessageErreur erreur={erreur} />
      {note && <p className="done-note" role="status">{note}</p>}

      <form className="fiche-bloc" onSubmit={enregistrer} aria-label={`Informations de ${e.prenom} ${e.nom}`}>
        <h3>Informations</h3>
        <div className="grille-2">
          <label className="champ">Prénom<input name="prenom" defaultValue={e.prenom} required maxLength={80} /></label>
          <label className="champ">Nom<input name="nom" defaultValue={e.nom} required maxLength={80} /></label>
        </div>
        <label className="champ">Téléphone (identifiant de connexion)
          <input name="telephone" defaultValue={e.telephone} required inputMode="tel" />
        </label>
        <label className="case"><input type="checkbox" checked={mineur} onChange={(ev) => setMineur(ev.target.checked)} /> Élève mineur</label>
        {mineur && (
          <label className="champ">Téléphone d’un parent<input name="telephone_parent" defaultValue={e.telephone_parent} required inputMode="tel" /></label>
        )}
        <p className="discret">Changer le numéro déconnecte l’élève : il se reconnecte avec le nouveau.</p>
        <button className="btn petit" type="submit" disabled={occupe}>Enregistrer</button>
      </form>

      <section className="fiche-bloc" aria-label="Classes">
        <h3>Classes</h3>
        <ul className="puces-affectations">
          {e.classes.map((c) => (
            <li key={c.id}>
              <span>{c.nom}{c.statut !== 'validee' ? ' (en attente)' : ''}</span>
              <button type="button" aria-label={`Retirer ${e.prenom} ${e.nom} de ${c.nom}`} disabled={occupe}
                onClick={() => void agir(() => api.delete(`${base}/classes/${c.id}/`), `Retiré de ${c.nom}.`)}>×</button>
            </li>
          ))}
          {e.classes.length === 0 && <li className="discret">Aucune classe</li>}
        </ul>
        {autres.length > 0 && (
          <form className="formulaire-ligne" onSubmit={(ev) => {
            ev.preventDefault()
            const g = new FormData(ev.currentTarget).get('groupe')
            if (g) void agir(() => api.post(`${base}/classes/`, { groupe: g }), 'Ajouté à la classe.')
          }}>
            <select name="groupe" aria-label="Ajouter à une classe" defaultValue="" required>
              <option value="" disabled>Ajouter à une classe…</option>
              {autres.map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}
            </select>
            <button className="btn petit ghost" type="submit" disabled={occupe}>Ajouter</button>
          </form>
        )}
        <p className="discret">Pour changer de classe : ajoute la nouvelle, puis retire l’ancienne. Son travail dans l’ancienne reste gardé.</p>
      </section>

      <section className="fiche-bloc" aria-label="Mot de passe">
        <h3>Mot de passe</h3>
        {mdp ? (
          <div className="encart succes" role="status">
            <p>Mot de passe provisoire de {e.prenom} (montré une seule fois ; à changer à sa prochaine connexion) :</p>
            <p className="mdp">{mdp}</p>
            <a className="btn petit" href={lienWhatsApp(messageMotDePasse(e, mdp), e.telephone)} target="_blank" rel="noreferrer">Envoyer à {e.prenom} (WhatsApp)</a>
            {e.mineur && e.telephone_parent && (
              <a className="btn petit ghost" href={lienWhatsApp(messageMotDePasse(e, mdp), e.telephone_parent)} target="_blank" rel="noreferrer">Envoyer au parent</a>
            )}
          </div>
        ) : (
          <>
            {e.demande_mot_de_passe && <p className="encart">{e.prenom} a demandé un nouveau mot de passe (« Mot de passe oublié ? »). Vérifie que c’est bien lui ou elle avant de l’envoyer.</p>}
            <button type="button" className="btn petit" disabled={occupe} onClick={() => void agir(async () => {
              setMdp((await api.post<{ mot_de_passe_provisoire: string }>(`admin/comptes/${e.id}/reinitialiser-mot-de-passe/`)).mot_de_passe_provisoire)
            })}>Donner un mot de passe provisoire</button>
          </>
        )}
      </section>

      <AccordIA eleve={e.id} mineur={mineur} />
      <AccordHibou eleve={e.id} mineur={mineur} />
      <section className="fiche-bloc" aria-label="Accès au compte">
        <h3>Accès au compte</h3>
        <div className="actions-ligne">
          {e.statut === 'en_attente' && <button type="button" className="btn petit" disabled={occupe} onClick={() => void agir(() => api.post(`admin/comptes/${e.id}/valider/`), 'Compte validé.')}>Valider le compte</button>}
          {e.statut === 'actif' && <button type="button" className="btn petit ghost" disabled={occupe} onClick={() => void agir(() => api.post(`admin/comptes/${e.id}/suspendre/`), 'Compte suspendu : il ne peut plus se connecter.')}>Suspendre</button>}
          {e.statut === 'suspendu' && <button type="button" className="btn petit" disabled={occupe} onClick={() => void agir(() => api.post(`admin/comptes/${e.id}/reactiver/`), 'Compte réactivé.')}>Réactiver</button>}
          {e.statut !== 'archive'
            ? <button type="button" className="btn petit ghost" disabled={occupe} onClick={() => void agir(() => api.post(`${base}/archiver/`), 'Compte archivé : il ne peut plus se connecter, son travail est gardé.')}>Archiver</button>
            : <button type="button" className="btn petit" disabled={occupe} onClick={() => void agir(() => api.post(`${base}/desarchiver/`), 'Compte réactivé.')}>Sortir des archives</button>}
        </div>
        <p className="discret">Suspendre : pause, en un clic. Archiver : l’élève a quitté MathNexus ; il sort des listes, ses notes restent.</p>
      </section>

      <section className="fiche-bloc danger" aria-label="Supprimer définitivement">
        <h3>Supprimer définitivement</h3>
        {suppression === null ? (
          <>
            <p className="discret">Efface le compte et tout son travail : copies, photos, notes, progression. On ne peut pas revenir en arrière.</p>
            <button type="button" className="btn petit danger" onClick={() => setSuppression('')}>Supprimer définitivement…</button>
          </>
        ) : (
          <form onSubmit={(ev) => {
            ev.preventDefault()
            void agir(async () => { await api.delete(`${base}/`, { confirmation: suppression }); fermer() })
          }}>
            <label className="champ">Pour confirmer, tape « {e.prenom} {e.nom} »
              <input value={suppression} onChange={(ev) => setSuppression(ev.target.value)} autoComplete="off" />
            </label>
            <div className="actions-ligne">
              <button className="btn petit danger" type="submit" disabled={occupe || !confirmationValide(suppression, e)}>Supprimer {e.prenom} {e.nom} et son travail</button>
              <button className="btn petit ghost" type="button" onClick={() => setSuppression(null)}>Annuler</button>
            </div>
          </form>
        )}
      </section>
    </div>
  )
}
