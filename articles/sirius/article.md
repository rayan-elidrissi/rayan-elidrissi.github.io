# When does a file become part of a dataset?

[Original article](https://rayan-elidrissi.github.io/articles/sirius/)

Rayan El Idrissi · SIRIUS, built with Ali B. · Sui Foundation hackathon · Consistency audit, December 2026

Engineering post · Code audit, fix and simulation

[Video demo](https://www.youtube.com/watch?v=xlXxQPLIW24) · [SIRIUS code](https://github.com/rayan-elidrissi/sirius) · [Fix and tests](https://rayan-elidrissi.github.io/articles/sirius/lab/sirius-fix.patch) · [Results](https://rayan-elidrissi.github.io/articles/sirius/lab/results/sirius_localnet.json)

At a Sui Foundation hackathon, Ali B. and I built SIRIUS, a versioning layer for datasets. Commits live on the Sui blockchain, file contents on Walrus storage. The contract refuses a commit whose parent is out of date, so two people should not be able to overwrite each other. Replaying our code in all 20 orders in which two commits can interleave showed otherwise. In 6 of them, one person’s edit silently replaced the other’s. In all 20, files vanished from the dataset. A fix brings both to zero, and the counts are the same on a private Sui network running the real contract. That network also exposed a bug my first tests had hidden: the permission check refused everyone. The fixed version also speaks the interface Sui uses today, which the original did not.

Fig. 01. Five simulated people editing 20 shared files over eight hours, 300 runs per point. All three designs include the full file list in each commit. They differ in how they treat a version published while someone was reviewing.

## Results

| Two people edit the same file, 20 orders | Edit silently replaced | Waiting edit erased | Files missing |
| --- | --- | --- | --- |
| Hackathon code, one server each | 6 | 0 | 20 |
| Hackathon code, one shared server | 0 | 18 | 20 |
| Fixed code, either setup | 0 | 0 | 0 |

The hackathon rows were measured with one repair already in place, the permission check described below. Without it, the second person cannot upload at all.

These counts come from the TypeScript code of the project. I first obtained them against a simulated Sui node, then again on a private network with the real contract and signed transactions. The two sets agree in every cell. The three columns are three separate bugs, and none of them shows in a demo with one user and one file.

## Bug one. The check guards the wrong window

The Move contract compares the parent supplied by the client with the current head of the repository. If they differ, it aborts with «E_FORK_DETECTED». That is optimistic concurrency control [1]. It works when the parent is the version the author was looking at.

Our client did something else. [CommitUseCase.ts](https://github.com/rayan-elidrissi/sirius/blob/HEAD/Backend/src/application/usecases/CommitUseCase.ts) asked the chain for the head at the moment of the commit and passed that value as the parent. In outline:

```
stage(file)                    # the author looks at version 4
...review for ten minutes...   # someone publishes version 5
parent = chain.head()          # returns 5
push(parent, manifest)         # 5 == 5, accepted
```

A second function, one layer below, then ignored the parent it received and read the head again. The comment above it says why: “This ensures we never have a fork error”. It did. The error was the protection. We had removed the warning and kept the accident.

## Bug two. A shared waiting room

Reading the code had not revealed this one. Running it did. Files wait in a local table between upload and commit, and that table recorded the repository without recording the author. With two people on one server, the first commit published whatever was waiting, then emptied the table for everyone.

In 18 of 20 orders, someone’s edit was no longer waiting and had not been accepted as their commit. The two remaining orders are those in which one person finishes before the other starts. Each waiting file now carries the address of its author, and a commit takes and clears only that author’s files.

## Bug three. A commit forgets what it does not mention

The manifest of a commit listed the files staged for that commit. Cloning reads the manifest of the latest commit and nothing else. If a dataset has three files and I commit a correction to one of them, the next person receives one file.

Git avoids this by making each commit point to a complete tree. The fixed client does the same. It starts from the file list of the current version and applies the author’s files on top.

## Bug four. A check that refused everyone

Before an upload, the server asks the contract whether the caller may write. The contract answers with two values, the bytes of a boolean and the name of its type. Our code decoded the second one. The word «bool» is never equal to 1, so the answer was always no, even for the owner.

Uploads by the owner still worked, because the server compares the owner’s address separately. A collaborator could not upload, and nobody could clone. My first tests had replaced this check with a function that says yes, which is how they missed it. They showed what two collaborators would do to each other once let in. They did not show that the door was locked.

The fix reads the right value. It also lets writers clone, since the contract’s list of readers does not include them.

## Racing on the real contract

A simulated node handles one request at a time. A blockchain has to order transactions that arrive together. So I had several people prepare and sign a commit on the same version, then sent all the transactions at once.

| Fixed code | Races | Exactly one accepted | All files kept after retries |
| --- | --- | --- | --- |
| Two people | 40 | 40 | 40 |
| Five people | 40 | 40 | 40 |
| Two people, first commit of a repository | 20 | 20 | 20 |

The contract also let exactly one commit through with the hackathon client. It was right all along. But after the retries, files were missing in all 100 of those races, because each commit still listed only its own files.

A commit cost 0.0034 SUI at the gas price of the private network. It took 0.5 seconds on my laptop with a single validator, which says little about a public network.

## A faster answer, an older truth

SIRIUS talked to Sui through JSON-RPC. The public servers have since switched that interface off, so the hackathon version can no longer read or commit on the public testnet. The fixed version uses its successor, gRPC. All the counts above stayed the same.

The move created a new bug, and a check written for it caught it. The new interface confirms a commit before the server that confirmed it shows the result. I published 30 commits in a row and read the head immediately after each one.

| 30 commits in a row | Old version read | Commit failed |
| --- | --- | --- |
| Return as soon as the network confirms | 15 | 15 |
| Wait until the server shows the commit | 0 | 0 |

Without the wait, every commit that went through was followed by a read of the previous version, and the next commit, prepared from outdated data, was rejected. It resembles the first bug, one layer lower: acting on a version that is no longer the latest. The server now waits until the commit can be read before it answers.

## Refuse less, lose nothing

The simplest repair is to pin the version seen at staging and refuse the commit if anything has changed since. It is safe and tiring. I simulated five people who each edit about every 30 minutes, with some files more popular than others and three seconds to sign.

| Mean review time | Silent overwrites, original rule | Refused, whole version pinned | Refused, same file checked |
| --- | --- | --- | --- |
| 30 seconds | 0.8% | 7.2% | 1.5% |
| 5 minutes | 7.1% | 33.7% | 7.3% |
| 30 minutes | 19.6% | 56.3% | 17.8% |

Pinning refuses a third of commits at five minutes, mostly because an edit to one label blocks an edit to an unrelated image. The fix therefore compares files. For each staged file, it asks whether that file differs between the version the author started from and the current one.

```
if head[path] != base[path]: refuse(path)   # someone changed this file
files  = head + staged                      # otherwise keep both edits
parent = head                               # the contract still guards signing
```

Both rules lose no edit. The second refuses 7.3% of commits at five minutes, and 6.8 of those points are two people changing the same file. The rest are commits published during the three seconds of signing, which the contract catches.

A refusal names the file and leaves the edit waiting. When the two people touch different files, both edits reach the final version in all 20 orders, after at most one retry each.

## Do the tests test anything?

Each part of the fix was broken on purpose to find out. Restoring the second head read, the bug behind that reassuring comment, left all 19 tests green. None of them covered a commit published while the manifest was uploading. A twentieth test now does. Undoing any of the four parts, the parent, the file check, the full list or the separate waiting files, makes at least one test fail.

## Three smaller findings

- When a wallet estimates the gas of a commit whose parent is out of date, the estimate already fails. The refusal then appears in the wallet as a technical error, before our clearer message can be shown.
- The field called «merkleRoot» holds a SHA-256 hash of the manifest text. It proves that the manifest is intact. It cannot prove that one file belongs to a commit without the whole manifest, which is what a Merkle tree provides.
- The clone path filled the decryption nonce with zeros because the manifest did not store it. The fix stores it. Files committed earlier cannot be decrypted from a clone and must be uploaded again.

## Limitations

- The network was private, with one validator, on one laptop. Walrus, the key service, the database and the wallet window are still simulated. On the public testnet, the fixed version found our contract and simulated the creation of a repository. It has not published anything there.
- The fourth bug follows from the answer format declared by the Sui library. I could not replay it on the original interface, which the servers no longer offer.
- The tests treat stage, prepare and push as three steps. They cover two people with one edit each, plus the upload case above.
- By default, the server records the version current at upload. Someone who edits an old copy for an hour and then uploads it can still replace newer work. The server accepts the version they started from, but our interface does not send it yet.
- A commit now keeps every file, so removing one from a dataset needs an explicit operation that does not exist yet.
- The people in the simulation follow random timings that I chose. The percentages depend on those choices. The zeros do not.

## What’s next

The fix is available here as a patch and is not in the public repository yet. The next step is a real commit on the public testnet, signed from a wallet in the browser. After that, the interface should send the version each person opened and explain a refusal that happens in the wallet.

## Acknowledgements

SIRIUS was built by Ali B. and me. The bugs described here are in our shared code. Any mistake in this analysis is mine.

The audit, the fix, its tests, the network experiment and the simulation were prepared with Claude, from Anthropic, and run on my laptop in December 2026. [Patch](https://rayan-elidrissi.github.io/articles/sirius/lab/sirius-fix.patch) · [Results with the real contract](https://rayan-elidrissi.github.io/articles/sirius/lab/results/sirius_localnet.json) · [Results with a simulated node](https://rayan-elidrissi.github.io/articles/sirius/lab/results/sirius_code.json) · [Network test](https://rayan-elidrissi.github.io/articles/sirius/lab/sirius_localnet.cjs) · [Simulation](https://rayan-elidrissi.github.io/articles/sirius/lab/sirius.py) · [Simulation results](https://rayan-elidrissi.github.io/articles/sirius/lab/results/sirius.json) · [How to rerun it](https://rayan-elidrissi.github.io/articles/sirius/lab/reproduce.txt)

## References

1. H. T. Kung and J. T. Robinson. [On Optimistic Methods for Concurrency Control](https://doi.org/10.1145/319566.319567). ACM TODS, 1981.
2. Git documentation. [git push --force-with-lease](https://git-scm.com/docs/git-push#Documentation/git-push.txt---force-with-leaseltrefnamegt). The same trap, with a background fetch playing the role of the late read.
3. SIRIUS sources. [sirius.move](https://github.com/rayan-elidrissi/sirius/blob/HEAD/Move/sources/sirius.move) and [schema.prisma](https://github.com/rayan-elidrissi/sirius/blob/HEAD/Backend/prisma/schema.prisma).

Related study · [Edge caching and local demand](https://rayan-elidrissi.github.io/articles/cache/)

## Related research

- [Edge caching and local demand](https://rayan-elidrissi.github.io/articles/cache/)
