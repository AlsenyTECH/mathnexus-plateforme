"""Lot 50 : chaque « Je ne comprends pas » déjà reçu devient le premier message de sa conversation. Rien n'est perdu :
une question marquée « Vu » reste close, les autres attendent toujours une réponse du prof."""
from django.db import migrations


def ouvrir_les_conversations(apps, schema_editor):
    Question = apps.get_model("seances", "QuestionEleve")
    Message = apps.get_model("seances", "MessageQuestion")
    lot = []
    for q in Question.objects.filter(messages__isnull=True).iterator():
        lot.append(Message(question=q, auteur="eleve", par_id=q.eleve_id, texte=q.texte, cree_le=q.cree_le))
        Question.objects.filter(pk=q.pk).update(active_le=q.cree_le, attend_prof=q.resolue_le is None)
    Message.objects.bulk_create(lot, batch_size=500)


class Migration(migrations.Migration):
    dependencies = [("seances", "0002_conversations")]
    operations = [migrations.RunPython(ouvrir_les_conversations, migrations.RunPython.noop)]
