/**
 * @file Page behavior. Runs the intro, the scroll link, and the contact modal.
 * @author Eneko Sanz <contact@eneko.me>
 * @copyright 2020–2026 Eneko Sanz
 * @license MIT
 */
import { ContactModal } from './ContactModal';

// Main elements
const mainElement = document.getElementsByTagName('main')[0];
const scrollToAnchor = document.getElementsByClassName('scroll')[0];
const getInTouchButton = document.querySelectorAll('.get-in-touch > button')[0];
const cvDownloadLinks = document.querySelectorAll('a.cv-download');
const fingerprintedCvLink = document.querySelector('.availability-cv');

// The build fingerprints asset URLs, but only rewrites the first match in HTML.
// TODO: Fix the fingerprinting library.
if (fingerprintedCvLink) {
  cvDownloadLinks.forEach(link => {
    link.href = fingerprintedCvLink.getAttribute('href');
  });
}

// Avoids scroll restoration on page reload
if(history && history.scrollRestoration) {
  history.scrollRestoration = 'manual';
}

// Removes .no-animate on body element when the background image
// loads and removes .no-scroll class when the animation finishes
var backgroundImg = new Image();
backgroundImg.onload = () => {
  document.body.classList.remove('no-animate');
  window.setTimeout(() => document.body.classList.remove('no-scroll'), 3800);
};
backgroundImg.src = 'img/bg.jpg';

// Scrolls to #main  when .scroll is clicked.
scrollToAnchor.addEventListener('click', () => {
  mainElement.scrollIntoView({
    behavior: 'smooth',
    block: 'start'
  });
  event.preventDefault();
});

// Creates and opens the contact modal when .get-in-touch is clicked.
let contactModal;
getInTouchButton.addEventListener('click', () => {
  contactModal = contactModal || new ContactModal();
  contactModal.open();
});
