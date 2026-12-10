/**
 * Lot 19 : les profs (administration). Un prof est affecté à une matière dans une classe.
 * Deux façons de l'ajouter : créer son compte (mot de passe provisoire montré une seule fois) ou lui donner un code
 * d'invitation (une classe, une matière, une seule fois, 7 jours). Le serveur vérifie que seul l'admin y a accès.
 */
import { useState, type FormEvent } from 'react'
import { api } from '../api/client'
import type { Affectation, GroupeAdmin, InvitationProfAdmin, ProfAdmin } from '../api/types'
import { Cadre, Chargement, MessageErreur, useDonnees, Vide } from '../composants/communs'
import { lienWhatsApp } from '../utilitaires'

interface Matiere { id: number; nom: string }

const jour = (iso: string) => new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })
const ETATS = { active: 'Active', utilisee: 'Utilisée', expiree: 'Expirée' } as const

/** Choisir une classe et une matière (les deux listes viennent du serveur). */
function ChoixAffectation({ classes, matieres, prefixe }: { classes: GroupeAdmin[]; matieres: Matiere[]; prefixe: string }) {
  return (
    <>
      <label className="champ">Classe
        <select name="groupe" required defaultValue="" id={`${prefixe}-groupe`}>
          <option value="" disabled>Choisir…</option>
          {classes.filter((c) => !c.archive).map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}
        </select>
      </label>
      <label className="champ">Matière
        <select name="matiere" required defaultValue="" id={`${prefixe}-matiere`}>
          <option value="" disabled>Choisir…</option>
          {matieres.map((m) => <option key={m.id} value={m.id}>{m.nom}</option>)}
        </select>
      </label>
    </>
  )
}

export function messageInvitation(code: string, classe: string, matiere: string): string {
  return `Bonjour, voici ton code pour créer ton compte de prof sur MathNexus (${classe}, ${matiere}) : ${code}\n`
    + `Va sur https://app.mathnexus.net/inscription et saisis ce code. Il ne sert qu'une fois et expire dans 7 jours.`
}

export function VueProfs({ profs, invitations, classes, matieres, recharger }: {
  profs: ProfAdmin[]; invitations: InvitationProfAdmin[]; classes: GroupeAdmin[]; matieres: Matiere[]; recharger: () => void
}) {
  const [erreur, setErreur] = useState<Error | null>(null)
  const [cree, setCree] = useState<ProfAdmin | null>(null)
  const [code, setCode] = useState<InvitationProfAdmin | null>(null)
  const [ajout, setAjout] = useState<string | null>(null)

  async function agir(f: () => Promise<unknown>) {
    setErreur(null)
    try { await f(); recharger() } catch (e) { setErreur(e as Error) }
  }
  function creerProf(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const form = e.currentTarget
    void agir(async () => {
      const p = await api.post<ProfAdmin>('admin/profs/', {
        prenom: f.get('prenom'), nom: f.get('nom'), telephone: f.get('telephone'),
        affectations: [{ groupe: f.get('groupe'), matiere: Number(f.get('matiere')) }],
      })
      setCree(p)
      form.reset()
    })
  }
  function creerCode(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    void agir(async () => setCode(await api.post<InvitationProfAdmin>('admin/invitations-profs/', { groupe: f.get('groupe'), matiere: Number(f.get('matiere')) })))
  }
  function affecter(e: FormEvent<HTMLFormElement>, prof: string) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    void agir(async () => {
      await api.post<Affectation>(`admin/profs/${prof}/affectations/`, { groupe: f.get('groupe'), matiere: Number(f.get('matiere')) })
      setAjout(null)
    })
  }

  return (
    <div className="profs-admin">
      <MessageErreur erreur={erreur} />
      <section className="carte">
        <h2>Profs et affectations</h2>
        <p className="discret">Un prof voit les élèves de ses classes, mais n'agit (progression, ouverture des étapes, séries) que sur les parcours de ses matières.</p>
        {profs.length === 0 && <Vide titre="Aucun prof pour l'instant" texte="Crée un compte ou donne un code d'invitation ci-dessous." />}
        <ul className="liste-profs">
          {profs.map((p) => (
            <li key={p.id} className="ligne-prof">
              <div className="ligne-prof-tete">
                <span className="avatar" aria-hidden="true">{(p.prenom[0] ?? '') + (p.nom[0] ?? '')}</span>
                <div><strong>{p.prenom} {p.nom}</strong><span className="discret"> · {p.telephone}</span></div>
                <button type="button" className="btn ghost petit" onClick={() => setAjout(ajout === p.id ? null : p.id)} aria-expanded={ajout === p.id}>
                  Ajouter une matière<span className="sr-only"> à {p.prenom} {p.nom}</span>
                </button>
              </div>
              <ul className="puces-affectations" aria-label={`Affectations de ${p.prenom} ${p.nom}`}>
                {p.affectations.map((a) => (
                  <li key={a.id}>
                    <span>{a.groupe_nom} · {a.matiere_nom}</span>
                    <button type="button" aria-label={`Retirer ${a.matiere_nom} en ${a.groupe_nom} à ${p.prenom} ${p.nom}`}
                      onClick={() => void agir(() => api.delete(`admin/profs/${p.id}/affectations/${a.id}/`))}>×</button>
                  </li>
                ))}
                {p.affectations.length === 0 && <li className="discret">Aucune affectation</li>}
              </ul>
              {ajout === p.id && (
                <form className="formulaire-ligne" onSubmit={(e) => affecter(e, p.id)}>
                  <ChoixAffectation classes={classes} matieres={matieres} prefixe={`ajout-${p.id}`} />
                  <button className="btn petit" type="submit">Affecter</button>
                </form>
              )}
            </li>
          ))}
        </ul>
      </section>

      <div className="grille-2 haut">
        <form className="carte formulaire-devoir" onSubmit={creerProf}>
          <h2>Créer le compte d'un prof</h2>
          <label className="champ">Prénom<input name="prenom" required maxLength={80} /></label>
          <label className="champ">Nom<input name="nom" required maxLength={80} /></label>
          <label className="champ">Téléphone<input name="telephone" required inputMode="tel" placeholder="77 123 45 67" /></label>
          <ChoixAffectation classes={classes} matieres={matieres} prefixe="creer" />
          <button className="btn" type="submit">Créer le compte</button>
          {cree?.mot_de_passe_provisoire && (
            <div className="encart succes" role="status">
              <p><strong>Compte de {cree.prenom} {cree.nom} créé.</strong> Mot de passe provisoire (montré une seule fois, à changer à la première connexion) :</p>
              <p className="mdp">{cree.mot_de_passe_provisoire}</p>
            </div>
          )}
        </form>

        <form className="carte formulaire-devoir" onSubmit={creerCode}>
          <h2>Donner un code d'invitation</h2>
          <p className="discret">Le prof crée lui-même son compte avec ce code. Il ne sert qu'une fois et expire dans 7 jours.</p>
          <ChoixAffectation classes={classes} matieres={matieres} prefixe="code" />
          <button className="btn" type="submit">Créer le code</button>
          {code?.code && (
            <div className="encart succes" role="status">
              <p><strong>Code pour {code.groupe_nom} · {code.matiere_nom}</strong> (montré une seule fois) :</p>
              <p className="mdp">{code.code}</p>
              <a className="btn ghost petit whatsapp" href={lienWhatsApp(messageInvitation(code.code, code.groupe_nom, code.matiere_nom))} target="_blank" rel="noreferrer">Envoyer par WhatsApp</a>
            </div>
          )}
        </form>
      </div>

      {invitations.length > 0 && (
        <section className="carte">
          <h2>Codes d'invitation</h2>
          <table className="tableau-resultats">
            <thead><tr><th>Classe · matière</th><th>Créé le</th><th>Expire le</th><th>État</th><th><span className="sr-only">Action</span></th></tr></thead>
            <tbody>
              {invitations.map((i) => (
                <tr key={i.id}>
                  <td>{i.groupe_nom} · {i.matiere_nom}</td>
                  <td>{jour(i.cree_le)}</td>
                  <td>{jour(i.expire_le)}</td>
                  <td>{ETATS[i.etat]}{i.utilisee_par ? ` par ${i.utilisee_par}` : ''}</td>
                  <td>{i.etat !== 'utilisee' && <button type="button" className="btn ghost petit" onClick={() => void agir(() => api.delete(`admin/invitations-profs/${i.id}/`))}>Retirer</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  )
}

export function PageProfs() {
  const profs = useDonnees(() => api.get<ProfAdmin[]>('admin/profs/'), [])
  const invitations = useDonnees(() => api.get<InvitationProfAdmin[]>('admin/invitations-profs/'), [])
  const classes = useDonnees(() => api.get<GroupeAdmin[]>('admin/groupes/'), [])
  const matieres = useDonnees(() => api.get<Matiere[]>('admin/matieres/'), [])
  const pret = profs.donnees && invitations.donnees && classes.donnees && matieres.donnees
  return (
    <Cadre titre="Profs">
      {!pret && !profs.erreur && <Chargement />}
      <MessageErreur erreur={profs.erreur ?? invitations.erreur ?? classes.erreur ?? matieres.erreur} onReessayer={profs.recharger} />
      {pret && <VueProfs profs={profs.donnees!} invitations={invitations.donnees!} classes={classes.donnees!} matieres={matieres.donnees!}
        recharger={() => { profs.recharger(); invitations.recharger() }} />}
    </Cadre>
  )
}
