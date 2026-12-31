/**
 * @file Contact form modal.
 * @author Eneko Sanz <contact@eneko.me>
 * @copyright 2020–2026 Eneko Sanz
 * @license MIT
 */

/**
 * Opens/closes contact modal, validates data and POSTs to '/contact'.
 *
 * @final
 */
export class ContactModal {
  /**
   * Selects required elements.
   */
  constructor() {
    const query = s => document.querySelectorAll(s);
    this.container = document.getElementsByClassName('contact-modal')[0];
    this.closeIcon = query('.contact-modal > svg.close-modal')[0];
    this.notifications = query('.contact-modal .notifications')[0];
    this.dismissIcon = query('.notifications svg.dismiss')[0];
    this.emailError = query('.notifications .email-error')[0];
    this.emptyError = query('.notifications .empty-error')[0];
    this.unknownError = query('.notifications .unknown-error')[0];
    this.rateLimitError = query('.notifications .rate-limit-error')[0];
    this.rateLimitMessage = this.rateLimitError.textContent;
    this.alreadySentError = query('.notifications .already-sent-error')[0];
    this.clickToStartOver = query('.notifications .already-sent-error > a')[0];
    this.successNotification = query('.notifications .success-notification')[0];
    this.nameInput = query('.contact-modal input.name-input')[0];
    this.emailInput = query('.contact-modal input.email-input')[0];
    this.textInput = query('.contact-modal textarea')[0];
    this.messageCount = query('.contact-modal .message-count')[0];
    this.inputs = [this.nameInput, this.emailInput, this.textInput];
    this.submitButton = query('.submission button')[0];
    this.submitButtonSpinner = query('.submission button svg')[0];
    this.submitButtonText = query('.submission button span')[0];
    this.setListeners();
  }

  /**
   * Sets event listeners.
   */
  setListeners() {
    this.dismissIcon.addEventListener('click', () => this.dismissNotifications());
    this.closeIcon.addEventListener('click', () => this.close());
    this.container.addEventListener('cancel', event => this.close(event));
    this.submitButton.addEventListener('click', event => this.submit(event));
    this.clickToStartOver.addEventListener('click', event => this.reset(event));
    this.textInput.addEventListener('input', () => this.updateMessageCount());
    this.updateMessageCount();
  }

  /**
   * Shows the modal window and blocks scroll on the page.
   */
  open() {
    if (this.container.open) return;

    // Save the scroll position
    this.pageScrollY = window.scrollY;

    // Show modal and block scroll. The 'modal-open' class on body sets
    // 'position: fixed', which makes the window's scroll position collapse
    // to 0 and snap to the top. That's why we offset it by -this.pageScrollY.
    this.container.showModal();
    this.container.focus({ preventScroll: true });
    document.body.style.top = `${-this.pageScrollY}px`;
    document.body.classList.add('modal-open', 'no-scroll');

    // Add the 'open' class on the next browser turn, so that CSS transitions
    // can run ('showModal' sets 'display' from 'none' to 'block'). If reduced
    // motion is enabled, the modal appears at once.
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.container.classList.add('open');
    } else {
      requestAnimationFrame(() => this.container.classList.add('open'));
    }
  }

  /**
   * Plays the close animation, then closes the dialog.
   *
   * @listens Event
   */
  async close(event) {
    event?.preventDefault();
    if (!this.container.classList.contains('open')) return;

    // Start the close transition.
    this.container.classList.remove('open');

    // Unlock body, remove the top offset and restore the scroll position.
    document.body.classList.remove('modal-open', 'no-scroll');
    document.body.style.top = '';
    window.scrollTo(0, this.pageScrollY);

    // Wait for the transition to finish before closing the modal.
    await Promise.allSettled(
      this.container.getAnimations().map(animation => animation.finished)
    );

    if (!this.container.classList.contains('open')) {
      this.container.close();
    }
  }

  /**
   * Clears input fields and dismisses notifications, if any.
   *
   * @listens MouseEvent
   */
  reset(event) {
    this.inputs.forEach(input => input.value = '');
    this.updateMessageCount();
    this.dismissNotifications();
    event.preventDefault();
  }

  /**
   * Shows how many characters the message has used of its maxlength.
   */
  updateMessageCount() {
    const count = this.textInput.value.length;
    this.messageCount.textContent = count + ' / ' + this.textInput.maxLength;
  }

  /**
   * Returns true if the value in this.emailInput matches dir@domain.tld.
   *
   * @return {boolean}
   */
  isEmailValid() {
    return /^.+@.+\..+$/.test(this.emailInput.value);
  }

  /**
   * @typedef {string} NotificationType
   * 
   * One of these strings:
   *  - emptyError
   *  - emailError
   *  - alreadySentError
   *  - successNotification
   *  - unknownError
   *  - rateLimitError
   */

  /**
   * Shows .notification with the NotificationType passed as parameter and
   * highlights the input elements in invalidInputs if any.
   * 
   * @param {NotificationType} notification
   * @param {HtmlElement[]}    [invalidInputs] Input or textarea elements
   *                                           to highlight.
   */
  showNotification(notification, invalidInputs) {
    if (invalidInputs) {
      invalidInputs.forEach(input => input.classList.add('invalid'));
    }

    this.emailError.classList.remove('show');
    this.emptyError.classList.remove('show');
    this.unknownError.classList.remove('show');
    this.rateLimitError.classList.remove('show');
    this.alreadySentError.classList.remove('show');
    this.successNotification.classList.remove('show');

    this.notifications.classList.remove('error');
    if (notification.indexOf('Error') !== -1) {
      this.notifications.classList.add('error');
    }

    this[notification].classList.add('show');
    this.notifications.classList.add('show');
  }

  /**
   * Parses retryAfter from a 429 response and shows the rate-limit message in
   * .rate-limit-error with {time} replaced by the wait time (e.g. '20 secs').
   *
   * @param {string} responseText
   */
  showRateLimitError(responseText) {
    let retryAfter;
    try {
      retryAfter = JSON.parse(responseText).retryAfter;
    } catch {
      this.showNotification('unknownError');
      return;
    }

    if (typeof retryAfter !== 'number' || retryAfter < 1) {
      this.showNotification('unknownError');
      return;
    }

    this.rateLimitError.textContent = this.rateLimitMessage.replace(
      '{time}',
      this.formatWaitTime(retryAfter)
    );
    this.showNotification('rateLimitError');
  }

  /**
   * Formats a wait in seconds as 'n sec', 'n min' or 'n hr'. Units take an
   * 's' when n is not 1. Minutes and hours are rounded up.
   *
   * @param  {number} seconds
   * @return {string}
   */
  formatWaitTime(seconds) {
    let value;
    let unit;
    if (seconds < 60) {
      value = seconds;
      unit = 'sec';
    } else if (seconds < 3600) {
      value = Math.ceil(seconds / 60);
      unit = 'min';
      if (value === 60) {
        value = 1;
        unit = 'hr';
      }
    } else {
      value = Math.ceil(seconds / 3600);
      unit = 'hr';
    }
    return value + ' ' + unit + (value === 1 ? '' : 's');
  }

  /**
   * Hides all notifications.
   *
   * @listens MouseEvent
   */
  dismissNotifications() {
    this.inputs.forEach(input => input.classList.remove('invalid'));
    this.notifications.classList.remove('show');
  }

  /**
   * Disables submitButton and shows a spinner inside.
   */
  showButtonSpinner() {
    this.submitButton.disabled = true;
    this.submitButton.classList.add('submitting');
    this.submitButtonSpinner.classList.add('show');
    this.submitButtonText.classList.remove('show');
  }

  /**
   * Enables submitButton and hides the spinner inside.
   */
  hideButtonSpinner() {
    this.submitButton.disabled = false;
    this.submitButton.classList.remove('submitting');
    this.submitButtonSpinner.classList.remove('show');
    this.submitButtonText.classList.add('show');
  }

  /**
   * Returns true if inputs are not empty after trimming, emailInput contains
   * a valid e-mail and the data has not been already submitted previously.
   * Returns false and shows the corresponding error notification otherwise.
   * 
   * @return {boolean}
   */
  isDataValid() {
    const emptyInputs = this.inputs.filter(input => input.value.trim() === '');

    if (emptyInputs.length) {
      this.showNotification('emptyError', emptyInputs);
      return false;
    }
    if (!this.isEmailValid()) {
      this.showNotification('emailError', [this.emailInput]);
      return false;
    }
    if (this.currentDataHash && this.currentDataHash === this.getDataHash()) {
      this.showNotification('alreadySentError', this.inputs);
      return false;
    }
    return true;
  }

  /**
   * Generates a hash with the data in the inputs after trimming. Based on the
   * String.hashCode implementation in Java.
   * 
   * @return {number} A 32 bit integer.
   */
  getDataHash() {
    const data = this.inputs.reduce((acc, cur) => acc + cur.value.trim(), '');
    let hash = 0, i, chr;
    for (i = 0; i < data.length; i++) {
      chr = data.charCodeAt(i);
      hash = ((hash << 5) - hash) + chr;
      hash |= 0;
    }
    return hash;
  }

  /**
   * If data in inputs is valid, submits the form to /contact.
   * 
   * If the server returns a 429, showRateLimitError is called. If the server
   * returns any other type of error or something unexpected happens, it shows
   * the unknownError notification.
   * 
   * If the request is successful, successNotification is shown and the hash
   * of the data is stored, so that validation prevents from submitting the
   * same data again.
   *
   * @listens MouseEvent
   * @param   {MouseEvent} event
   */
  submit(event) {
    event.preventDefault();
    this.dismissNotifications();

    if (this.isDataValid()) {
      const request = new XMLHttpRequest();
      this.showButtonSpinner();
      request.open('POST', '/contact', true);

      request.onload = () => {
        this.hideButtonSpinner();
        this.dismissNotifications();
        if (request.status === 200) {
          this.showNotification('successNotification');
          this.currentDataHash = this.getDataHash();
        } else if (request.status === 429) {
          this.showRateLimitError(request.responseText);
        } else {
          this.showNotification('unknownError');
        }
      };

      request.onerror = () => {
        this.hideButtonSpinner();
        this.dismissNotifications();
        this.showNotification('unknownError');
      };

      request.setRequestHeader('Content-Type', 'application/json; charset=UTF-8');
      request.send(JSON.stringify({
        name: this.nameInput.value,
        email: this.emailInput.value,
        text: this.textInput.value
      }));
    }
  }
}
